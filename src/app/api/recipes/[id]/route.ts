import type { NextRequest, NextResponse } from "next/server";
import { NotFoundError, ValidationError } from "~/lib/errors";
import { z } from "zod";
import { validateId, validateUpdateRecipe } from "~/lib/validation";
import { getRecipe, updateRecipe } from "~/server/queries";
import { validateRequestBody } from "~/lib/middleware/validate-request";
import type { UpdateRecipeInput } from "~/types";
import { apiSuccess } from "~/lib/api-response";
import { schemas } from "~/lib/schemas";
import { withApiHandler } from "~/lib/api-handler";
import { revalidatePath } from "next/cache";

const recipeIdRateLimiter = {
  maxRequests: 100,
  windowMs: 60 * 1000,
  path: "/api/recipes/[id]",
} as const;

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id: idParam } = await context.params;
  return withApiHandler(recipeIdRateLimiter, async (req, _userId) => {
    const id = validateId(idParam);
    const updateData = (await validateRequestBody(
      req,
      schemas.updatedRecipe.partial().extend({ link: z.string().optional() })
    )) as UpdateRecipeInput;

    const validatedData = validateUpdateRecipe(updateData);

    if (Object.keys(validatedData).length === 0) {
      throw new ValidationError("No valid fields provided for update");
    }

    const updatedRecipe = await updateRecipe(id, validatedData, req);

    revalidatePath("/");
    revalidatePath(`/img/${id}`);

    const response = apiSuccess(updatedRecipe);
    response.headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");

    return response;
  })(request);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id: idParam } = await context.params;
  return withApiHandler(recipeIdRateLimiter, async (_req, userId) => {
    const id = validateId(idParam);

    const recipe = await getRecipe(id, userId);
    if (!recipe) {
      throw new NotFoundError("Recipe not found");
    }

    const response = apiSuccess(recipe);
    response.headers.set("Cache-Control", "private, max-age=0, must-revalidate");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Vary", "Accept-Encoding");

    return response;
  })(request);
}
