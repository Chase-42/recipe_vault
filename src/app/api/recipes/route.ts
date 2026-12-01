import { revalidatePath } from "next/cache";
import { apiPaginated, apiSuccess } from "~/lib/api-response";
import { withApiHandler } from "~/lib/api-handler";
import { ValidationError } from "~/lib/errors";
import { logger } from "~/lib/logger";
import { validateRequestBody } from "~/lib/middleware/validate-request";
import { schemas } from "~/lib/schemas";
import { validateUrl } from "~/lib/validation";
import { db } from "~/server/db";
import { recipes } from "~/server/db/schema";
import { deleteRecipe, getMyRecipes } from "~/server/queries";
import { scrapeRecipe } from "~/utils/recipe-scrapers";
import { processRecipeData } from "~/utils/recipeProcessing";

const FLASK_BASE_URL =
  process.env.NODE_ENV === "development"
    ? "http://localhost:5328/"
    : `${process.env.NEXT_PUBLIC_DOMAIN}/`;

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 12;

const recipesRateLimiter = {
  maxRequests: 100,
  windowMs: 60 * 1000,
  path: "/api/recipes",
} as const;

// GET /api/recipes - Retrieves paginated recipes for the authenticated user
export const GET = withApiHandler(recipesRateLimiter, async (req, userId) => {
  const searchParams = new URL(req.url).searchParams;

  const limitParam = searchParams.get("limit");
  const offsetParam = searchParams.get("offset");

  const rawParams = {
    offset: offsetParam ? Number(offsetParam) : 0,
    limit:
      limitParam && limitParam !== ""
        ? Number(limitParam)
        : DEFAULT_LIMIT,
    search: searchParams.get("search") ?? undefined,
    category: searchParams.get("category") ?? "All",
    sort: searchParams.get("sort") ?? "newest",
  };
  const params = schemas.searchParamsSchema.parse(rawParams);

  if (params.limit > MAX_LIMIT) {
    params.limit = MAX_LIMIT;
  }

  const { recipes: recipeList, total } = await getMyRecipes(
    userId,
    { offset: params.offset, limit: params.limit },
    {
      searchQuery: params.search,
      category: params.category,
      sortBy: params.sort,
    }
  );

  const totalPages = Math.ceil(total / params.limit);
  const currentPage = Math.floor(params.offset / params.limit) + 1;

  const response = apiPaginated(recipeList, {
    total,
    offset: params.offset,
    limit: params.limit,
    hasNextPage: currentPage < totalPages,
    hasPreviousPage: currentPage > 1,
    totalPages,
    currentPage,
  });

  response.headers.set("Cache-Control", "private, no-cache");

  return response;
});

// POST /api/recipes - Creates a new recipe by scraping the provided URL
export const POST = withApiHandler(recipesRateLimiter, async (req, userId) => {
  const log = logger.forComponent("RecipesAPI").forAction("POST");
  const { link } = await validateRequestBody(req, schemas.createRecipeRequest);

  if (!link.trim()) {
    throw new ValidationError("Valid link required");
  }

  if (!validateUrl(link)) {
    throw new ValidationError("Invalid URL format");
  }

  log.debug("Scraping recipe", { link, userId });

  const scrapedData = await scrapeRecipe(link, FLASK_BASE_URL);
  const processedData = await processRecipeData(scrapedData, link);

  const [recipe] = await db
    .insert(recipes)
    .values({
      link,
      imageUrl: processedData.imageUrl,
      imageWidth: processedData.imageWidth,
      imageHeight: processedData.imageHeight,
      blurDataUrl: processedData.blurDataURL,
      instructions: processedData.instructions,
      ingredients: processedData.ingredients.join("\n"),
      name: processedData.name,
      userId,
    })
    .returning();

  if (!recipe) {
    throw new Error("Failed to create recipe - no data returned");
  }

  log.info("Recipe created successfully", { recipeId: recipe.id, link });
  revalidatePath("/");

  return apiSuccess(recipe, 201);
});

// DELETE /api/recipes?id=<recipeId> - Deletes a recipe by ID
export const DELETE = withApiHandler(recipesRateLimiter, async (req, _userId) => {
  const log = logger.forComponent("RecipesAPI").forAction("DELETE");
  const { searchParams } = new URL(req.url);
  const idParam = searchParams.get("id");

  if (!idParam) {
    throw new ValidationError("Recipe ID is required");
  }

  const id = Number(idParam);
  if (!id || Number.isNaN(id) || id <= 0) {
    throw new ValidationError("Valid recipe ID required");
  }

  await deleteRecipe(id, req);

  log.info("Recipe deleted successfully", { recipeId: id });
  revalidatePath("/");

  return apiSuccess({ id }, 200);
});
