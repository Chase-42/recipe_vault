"use client";

import { IconHeart } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import type { Recipe, RecipeSearchMatch } from "~/types";
import { useSearch } from "~/providers";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { useQueryClient } from "@tanstack/react-query";
import { fetchRecipe } from "~/utils/recipeService";
import { recipeKey } from "~/utils/query-keys";

interface RecipeCardProps {
  recipe: Recipe;
  searchMatches?: RecipeSearchMatch[];
  onDelete: (id: number) => void;
  onFavoriteToggle: (id: number) => void;
  priority?: boolean;
}

const IMAGE_STYLE = { transform: "translateZ(0)", willChange: "transform" } as const;

// ─── Search match helpers ─────────────────────────────────────────────────────

function indicesEqual(
  a: Array<[number, number]> | undefined,
  b: Array<[number, number]> | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((pair, j) => pair[0] === b[j]?.[0] && pair[1] === b[j]?.[1]);
}

function highlightText(
  text: string,
  matches: Array<[number, number]> | undefined,
  searchTerm: string
): React.ReactNode {
  if (!matches || !searchTerm) return text;

  const result = [];
  let lastIndex = 0;

  for (const [start, end] of matches) {
    if (start > lastIndex) {
      result.push(text.slice(lastIndex, start));
    }
    result.push(
      <span key={start} className="bg-yellow-500/30">
        {text.slice(start, end + 1)}
      </span>
    );
    lastIndex = end + 1;
  }

  if (lastIndex < text.length) {
    result.push(text.slice(lastIndex));
  }

  return result;
}

// ─── Favorite button ─────────────────────────────────────────────────────────

function RecipeFavoriteButton({ favorite, onToggle }: { favorite: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        "recipe-card-favorite absolute right-0 top-0 z-20 p-2 transition-opacity duration-150",
        favorite && "is-favorite"
      )}
      aria-label={favorite ? "Unfavorite" : "Favorite"}
    >
      <IconHeart
        size={24}
        className={cn(
          "transition-colors duration-150",
          favorite ? "text-[hsl(var(--recipe-red))]" : "text-white"
        )}
        strokeWidth={2}
        fill={favorite ? "currentColor" : "none"}
      />
    </button>
  );
}

// ─── Prefetch hook ────────────────────────────────────────────────────────────

function usePrefetch(recipeId: number, imageUrl: string) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const cardRef = useRef<HTMLDivElement>(null);
  const prefetchedRef = useRef(false);
  const imagePreloadedRef = useRef(false);

  const doPrefetch = useCallback(() => {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;

    void router.prefetch(`/img/${recipeId}`);
    void router.prefetch(`/edit/${recipeId}`);
    void router.prefetch(`/print/${recipeId}`);

    const cacheKey = recipeKey(recipeId);
    if (!queryClient.getQueryData(cacheKey)) {
      void queryClient.prefetchQuery({
        queryKey: cacheKey,
        queryFn: () => fetchRecipe(recipeId),
        gcTime: 1000 * 60 * 30,
      });
    }
  }, [recipeId, router, queryClient]);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || prefetchedRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          doPrefetch();
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(card);
    return () => observer.disconnect();
  }, [doPrefetch]);

  const onPointerEnter = useCallback(() => {
    doPrefetch();
    if (imagePreloadedRef.current) return;
    imagePreloadedRef.current = true;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = imageUrl;
    document.head.appendChild(link);
  }, [doPrefetch, imageUrl]);

  return { cardRef, onPointerEnter };
}

// ─── Main component ───────────────────────────────────────────────────────────

function RecipeCard({
  recipe,
  searchMatches,
  onDelete,
  onFavoriteToggle,
  priority = false,
}: RecipeCardProps) {
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const router = useRouter();
  const imageRef = useRef<HTMLImageElement>(null);
  const { searchTerm } = useSearch();
  const { cardRef, onPointerEnter } = usePrefetch(recipe.id, recipe.imageUrl);

  const handleNavigate = useCallback(
    (e: React.MouseEvent, href: string) => {
      e.preventDefault();
      setIsNavigating(true);
      router.push(href);
    },
    [router]
  );

  const handleFavoriteToggle = useCallback(() => {
    onFavoriteToggle(recipe.id);
  }, [recipe.id, onFavoriteToggle]);

  const handleImageLoadComplete = useCallback(() => {
    setIsImageLoaded(true);
  }, []);

  useEffect(() => {
    if (imageRef.current?.complete) {
      handleImageLoadComplete();
    }
  }, [handleImageLoadComplete]);

  const nameMatches = useMemo(
    () => searchMatches?.find((m) => m.key === "name")?.indices,
    [searchMatches]
  );
  const categoryMatches = useMemo(
    () => searchMatches?.find((m) => m.key === "categories")?.indices,
    [searchMatches]
  );
  const tagMatches = useMemo(
    () => searchMatches?.find((m) => m.key === "tags")?.indices,
    [searchMatches]
  );

  const imageClassName = useMemo(
    () =>
      cn(
        "h-full w-full object-cover transition-transform duration-[10ms]",
        !isImageLoaded && "blur-sm",
        isNavigating ? "scale-95 brightness-75" : "group-hover:scale-105 group-active:scale-105"
      ),
    [isImageLoaded, isNavigating]
  );

  return (
    <div
      ref={cardRef}
      className={cn(
        "recipe-card group relative flex max-w-md flex-col items-center rounded-md p-4 text-white shadow-md overflow-hidden",
        isNavigating && "scale-[0.97] opacity-70"
      )}
      onPointerEnter={onPointerEnter}
      onTouchStart={
        // empty handler enables CSS :hover on iOS Safari for non-link elements
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        () => {}
      }
    >
      <svg
        className="absolute inset-[1px] h-[calc(100%-2px)] w-[calc(100%-2px)] pointer-events-none"
        fill="none"
        aria-hidden="true"
      >
        <title>Decorative card border</title>
        <rect
          className="animated-border"
          x="0"
          y="0"
          width="100%"
          height="100%"
          rx="6"
          stroke="white"
          strokeWidth="2"
        />
      </svg>
      <RecipeFavoriteButton favorite={recipe.favorite} onToggle={handleFavoriteToggle} />
      <div className="relative z-10 w-full">

      <div className="flex w-full flex-col items-center">
        <h2 className="mb-2 break-words text-center text-lg font-semibold">
          {highlightText(recipe.name, nameMatches, searchTerm)}
        </h2>
        {(recipe.categories ?? recipe.tags) && (
          <div className="mb-2 flex flex-wrap gap-2">
            {recipe.categories?.map((cat) => (
              <Badge
                key={cat}
                variant="secondary"
                className={cn(categoryMatches && "bg-yellow-500/30")}
              >
                {cat}
              </Badge>
            ))}
            {recipe.tags?.map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className={cn(tagMatches && "bg-yellow-500/30")}
              >
                {tag}
              </Badge>
            ))}
          </div>
        )}
        <Link
          href={`/img/${recipe.id}`}
          prefetch={true}
          onClick={(e) => handleNavigate(e, `/img/${recipe.id}`)}
          className={cn(
            "group relative mb-4 w-full",
            isNavigating && "pointer-events-none"
          )}
        >
          <div className={cn(
            "relative aspect-square w-full overflow-hidden rounded-md transition-transform duration-[10ms]",
            isNavigating && "scale-[0.97]"
          )}>
            <Image
              ref={imageRef}
              src={recipe.imageUrl}
              className={imageClassName}
              style={IMAGE_STYLE}
              width={400}
              height={400}
              alt={recipe.name}
              placeholder="blur"
              blurDataURL={recipe.blurDataUrl}
              priority={priority}
              loading={priority ? "eager" : "lazy"}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
              onLoad={handleImageLoadComplete}
              onError={handleImageLoadComplete}
              quality={75}
              fetchPriority={priority ? "high" : "auto"}
            />
            {!isImageLoaded && (
              <div
                className="absolute inset-0 bg-gray-700/20 blur-sm"
                aria-hidden="true"
              />
            )}
          </div>
        </Link>

        <div className="recipe-card-actions flex w-full justify-center gap-3 pt-2 transition-opacity duration-150">
          <Link href={`/edit/${recipe.id}`} prefetch={true} onClick={(e) => handleNavigate(e, `/edit/${recipe.id}`)} aria-label={`Edit recipe: ${recipe.name}`}>
            <Button
              variant="secondary"
              size="sm"
              className="bg-gray-700 text-white border border-gray-500 backdrop-blur-sm transition-all duration-150 hover:bg-gray-600 hover:border-gray-400 hover:scale-105 active:scale-95 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black shadow-lg font-medium"
            >
              Edit
            </Button>
          </Link>
          <Link href={`/print/${recipe.id}`} prefetch={true} onClick={(e) => handleNavigate(e, `/print/${recipe.id}`)} aria-label={`Print recipe: ${recipe.name}`}>
            <Button
              variant="secondary"
              size="sm"
              className="bg-gray-700 text-white border border-gray-500 backdrop-blur-sm transition-all duration-150 hover:bg-gray-600 hover:border-gray-400 hover:scale-105 active:scale-95 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black shadow-lg font-medium"
            >
              Print
            </Button>
          </Link>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="secondary"
                size="sm"
                className="bg-red-600 text-white border border-red-500 backdrop-blur-sm transition-all duration-150 hover:bg-red-700 hover:border-red-400 hover:scale-105 active:scale-95 focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black shadow-lg font-medium"
                aria-label={`Delete recipe: ${recipe.name}`}
              >
                Delete
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                <AlertDialogDescription>
                  This action cannot be undone. This will permanently delete the
                  recipe.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => onDelete(recipe.id)}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
      </div>
    </div>
  );
}

// ─── Memo comparator ──────────────────────────────────────────────────────────

function searchMatchesEqual(
  a: RecipeSearchMatch[] | undefined,
  b: RecipeSearchMatch[] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every(
    (match, i) => match.key === b[i]?.key && indicesEqual(match.indices, b[i]?.indices)
  );
}

export default memo(RecipeCard, (prevProps, nextProps) => {
  if (prevProps.recipe.id !== nextProps.recipe.id) return false;
  if (prevProps.recipe.favorite !== nextProps.recipe.favorite) return false;
  if (prevProps.priority !== nextProps.priority) return false;
  if (prevProps.onDelete !== nextProps.onDelete) return false;
  if (prevProps.onFavoriteToggle !== nextProps.onFavoriteToggle) return false;

  return searchMatchesEqual(prevProps.searchMatches, nextProps.searchMatches);
});
