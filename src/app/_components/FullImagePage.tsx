"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GripHorizontal,
  GripVertical,
  ShoppingCart,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { AddToListModal } from "~/components/shopping-lists/AddToListModal";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { useRecipeProgress } from "~/hooks/useRecipeProgress";
import { cn } from "~/lib/utils";
import { useHeaderContext } from "~/providers/HeaderContext";
import type { Recipe } from "~/types";
import { recipeKey } from "~/utils/query-keys";
import { fetchRecipe } from "~/utils/recipeService";
import { scaleIngredientLine } from "~/utils/scaleIngredient";
import LoadingSpinner from "./LoadingSpinner";

// Constants for resizable panels
const MIN_PANEL_SIZE = 20;
const MAX_PANEL_SIZE = 55;
const DEFAULT_LEFT_PANEL_WIDTH = 38;
const DEFAULT_IMAGE_HEIGHT = 40;

const CLEAR_PROGRESS_CLASSES = "border-green-600 text-green-500 hover:bg-green-600/20 hover:text-green-400";

// Helper to toggle an item in a Set
const toggleSetItem = <T,>(set: Set<T>, item: T): Set<T> => {
  const newSet = new Set(set);
  if (newSet.has(item)) {
    newSet.delete(item);
  } else {
    newSet.add(item);
  }
  return newSet;
};

// Helper for keyboard event handling
const handleKeyboardToggle = (e: React.KeyboardEvent, callback: () => void) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    callback();
  }
};

interface FullPageImageViewProps {
  id: number;
  initialRecipe?: Recipe | null;
  loadingFallback?: React.ReactNode;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function HideImageButton({ onHide }: { onHide: () => void }) {
  return (
    <button
      type="button"
      onClick={onHide}
      className="absolute bottom-2 right-2 z-10 flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-xs text-white backdrop-blur-sm transition-colors hover:bg-black/80"
    >
      <ChevronUp className="h-3.5 w-3.5" />
      Hide
    </button>
  );
}

interface SectionHeaderProps {
  title: string;
  checkedCount: number;
  totalCount: number;
  label: string;
  children?: React.ReactNode;
}

function SectionHeader({ title, checkedCount, totalCount, label, children }: SectionHeaderProps) {
  return (
    <div className="mb-3 flex flex-shrink-0 flex-col items-start gap-1.5">
      <div className="flex items-center gap-2">
        <h2 className="whitespace-nowrap text-lg font-semibold text-foreground">{title}</h2>
        <Badge
          variant="outline"
          className={cn(
            "whitespace-nowrap",
            checkedCount === totalCount && totalCount > 0
              ? "border-green-800 bg-green-900/30 text-green-400"
              : ""
          )}
        >
          {checkedCount} of {totalCount} {label}
        </Badge>
      </div>
      {children}
    </div>
  );
}

interface PortionControlProps {
  scale: number;
  onDecrement: () => void;
  onIncrement: () => void;
}

function PortionControl({ scale, onDecrement, onIncrement }: PortionControlProps) {
  return (
    <div className="ml-auto flex items-center gap-2">
      <span className="text-xs text-zinc-400">Servings</span>
      <div className="flex items-center gap-0 rounded-md border border-white/20 overflow-hidden">
        <button
          type="button"
          onClick={onDecrement}
          disabled={scale === 1}
          className="flex h-7 w-7 items-center justify-center text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Decrease portions"
        >
          −
        </button>
        <span className="w-8 text-center text-sm font-semibold tabular-nums text-white border-x border-white/20">
          {scale}
        </span>
        <button
          type="button"
          onClick={onIncrement}
          disabled={scale === 8}
          className="flex h-7 w-7 items-center justify-center text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Increase portions"
        >
          +
        </button>
      </div>
    </div>
  );
}

// ─── Panel resize hook ─────────────────────────────────────────────────────────

function usePanelResize() {
  const [leftPanelWidth, setLeftPanelWidth] = useState(DEFAULT_LEFT_PANEL_WIDTH);
  const [imageHeight, setImageHeight] = useState(DEFAULT_IMAGE_HEIGHT);
  const [isDraggingHorizontal, setIsDraggingHorizontal] = useState(false);
  const [isDraggingVertical, setIsDraggingVertical] = useState(false);

  const horizontalDividerRef = useRef<HTMLDivElement>(null);
  const verticalDividerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const leftPanelRef = useRef<HTMLDivElement>(null);

  const handleHorizontalMove = useCallback(
    (clientX: number) => {
      if (!isDraggingHorizontal || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setLeftPanelWidth(Math.max(MIN_PANEL_SIZE, Math.min(MAX_PANEL_SIZE, pct)));
    },
    [isDraggingHorizontal]
  );

  const handleVerticalMove = useCallback(
    (clientY: number) => {
      if (!isDraggingVertical || !leftPanelRef.current) return;
      const rect = leftPanelRef.current.getBoundingClientRect();
      const pct = ((clientY - rect.top) / rect.height) * 100;
      setImageHeight(Math.max(MIN_PANEL_SIZE, Math.min(MAX_PANEL_SIZE, pct)));
    },
    [isDraggingVertical]
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isDraggingHorizontal) handleHorizontalMove(e.clientX);
      else if (isDraggingVertical) handleVerticalMove(e.clientY);
    },
    [isDraggingHorizontal, isDraggingVertical, handleHorizontalMove, handleVerticalMove]
  );

  const handleMouseUp = useCallback(() => {
    setIsDraggingHorizontal(false);
    setIsDraggingVertical(false);
  }, []);

  const startDragFromTarget = useCallback(
    (target: EventTarget | null, preventDefault: () => void) => {
      if (horizontalDividerRef.current?.contains(target as Node)) {
        preventDefault();
        setIsDraggingHorizontal(true);
      } else if (verticalDividerRef.current?.contains(target as Node)) {
        preventDefault();
        setIsDraggingVertical(true);
      }
    },
    []
  );

  const handleMouseDown = useCallback(
    (e: MouseEvent) => {
      startDragFromTarget(e.target, () => e.preventDefault());
    },
    [startDragFromTarget]
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (isDraggingHorizontal) {
        e.preventDefault();
        handleHorizontalMove(touch.clientX);
      } else if (isDraggingVertical) {
        e.preventDefault();
        handleVerticalMove(touch.clientY);
      }
    },
    [isDraggingHorizontal, isDraggingVertical, handleHorizontalMove, handleVerticalMove]
  );

  const handleTouchEnd = useCallback(() => {
    setIsDraggingHorizontal(false);
    setIsDraggingVertical(false);
  }, []);

  const handleTouchStart = useCallback(
    (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      startDragFromTarget(e.target, () => e.preventDefault());
    },
    [startDragFromTarget]
  );

  useEffect(() => {
    if (isDraggingHorizontal || isDraggingVertical) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.addEventListener("touchmove", handleTouchMove, { passive: false });
      document.addEventListener("touchend", handleTouchEnd);
      return () => {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
        document.removeEventListener("touchmove", handleTouchMove);
        document.removeEventListener("touchend", handleTouchEnd);
      };
    }
  }, [
    isDraggingHorizontal,
    isDraggingVertical,
    handleMouseMove,
    handleMouseUp,
    handleTouchMove,
    handleTouchEnd,
  ]);

  useEffect(() => {
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("touchstart", handleTouchStart, { passive: false });
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("touchstart", handleTouchStart);
    };
  }, [handleMouseDown, handleTouchStart]);

  return {
    leftPanelWidth,
    imageHeight,
    isDraggingHorizontal,
    isDraggingVertical,
    horizontalDividerRef,
    verticalDividerRef,
    containerRef,
    leftPanelRef,
  };
}

// ─── Recipe query + header sync hook ──────────────────────────────────────────

function useRecipeQuery(id: number, initialRecipe?: Recipe | null) {
  const { setRecipeData } = useHeaderContext();
  const queryClient = useQueryClient();
  const cachedData = queryClient.getQueryData<Recipe>(recipeKey(id));

  const { data: recipe, error, isLoading } = useQuery<Recipe>({
    queryKey: recipeKey(id),
    queryFn: () => fetchRecipe(id),
    initialData: cachedData ?? initialRecipe ?? undefined,
    gcTime: 1000 * 60 * 30,
    staleTime: 1000 * 60 * 5,
    refetchOnMount: !(cachedData ?? initialRecipe),
  });

  const recipeId = recipe?.id;
  const recipeName = recipe?.name;
  const recipeFavorite = recipe?.favorite;

  useEffect(() => {
    if (recipeId !== undefined && recipeName !== undefined) {
      setRecipeData({
        id: recipeId,
        name: recipeName,
        favorite: recipeFavorite ?? false,
      });
    }
    return () => setRecipeData(null);
  }, [recipeId, recipeName, recipeFavorite, setRecipeData]);

  return { recipe, error, isLoading };
}

// ─── Module-level render helpers ──────────────────────────────────────────────

function renderIngredient(
  ingredient: string,
  index: number,
  scale: number,
  checkedIngredients: Set<number>,
  onToggle: (index: number) => void
) {
  const scaled = scaleIngredientLine(ingredient, scale);
  const key = `ingredient-${index}-${ingredient.trim().toLowerCase().replace(/\s+/g, "-")}`;
  const isChecked = checkedIngredients.has(index);
  return (
    <div key={key} className="flex items-start gap-3 py-1">
      <Checkbox
        id={key}
        checked={isChecked}
        onCheckedChange={() => onToggle(index)}
        className="mt-0.5 data-[state=checked]:border-green-600 data-[state=checked]:bg-green-600"
      />
      <label
        htmlFor={key}
        className={cn(
          "text-sm leading-relaxed cursor-pointer",
          isChecked ? "line-through text-green-600" : "text-foreground"
        )}
      >
        {scaled}
      </label>
    </div>
  );
}

function renderInstruction(
  instruction: string,
  index: number,
  checkedInstructions: Set<number>,
  onToggle: (index: number) => void
) {
  const key = `instruction-${index}-${instruction.trim().toLowerCase().slice(0, 32).replace(/\s+/g, "-")}`;
  const isChecked = checkedInstructions.has(index);
  const handleToggle = () => onToggle(index);
  return (
    <div key={key} className="flex gap-3 items-start">
      <button
        type="button"
        onClick={handleToggle}
        onKeyDown={(e) => handleKeyboardToggle(e, handleToggle)}
        className={cn(
          "flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-medium transition-all duration-200 cursor-pointer active:scale-95",
          isChecked ? "bg-green-600 text-white" : "bg-primary text-primary-foreground"
        )}
        aria-label={`Mark step ${index + 1} as ${isChecked ? "incomplete" : "complete"}`}
      >
        {isChecked ? <Check className="h-4 w-4" /> : index + 1}
      </button>
      <button
        type="button"
        onClick={handleToggle}
        onKeyDown={(e) => handleKeyboardToggle(e, handleToggle)}
        className={cn(
          "text-sm leading-relaxed flex-1 cursor-pointer text-left",
          isChecked ? "line-through text-green-600" : "text-foreground/90"
        )}
      >
        {instruction}
      </button>
    </div>
  );
}

// ─── Mobile layout ─────────────────────────────────────────────────────────────

interface MobileRecipeViewProps {
  recipe: Recipe;
  imageVisible: boolean;
  onHideImage: () => void;
  onShowImage: () => void;
  scale: number;
  onDecrement: () => void;
  onIncrement: () => void;
  ingredients: string[];
  instructions: string[];
  checkedIngredients: Set<number>;
  checkedInstructions: Set<number>;
  onToggleIngredient: (index: number) => void;
  onToggleInstruction: (index: number) => void;
  hasProgress: boolean;
  onClearProgress: () => void;
  onAddToList: () => void;
}

function MobileRecipeView({
  recipe,
  imageVisible,
  onHideImage,
  onShowImage,
  scale,
  onDecrement,
  onIncrement,
  ingredients,
  instructions,
  checkedIngredients,
  checkedInstructions,
  onToggleIngredient,
  onToggleInstruction,
  hasProgress,
  onClearProgress,
  onAddToList,
}: MobileRecipeViewProps) {
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="relative w-full overflow-hidden transition-[height] duration-300 ease-in-out"
          style={{ height: imageVisible ? "40vh" : 0 }}
        >
          <Image
            src={recipe.imageUrl}
            alt={`Image of ${recipe.name}`}
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <HideImageButton onHide={onHideImage} />
        </div>
        {!imageVisible && (
          <button
            type="button"
            onClick={onShowImage}
            className="flex w-full items-center justify-end gap-1.5 border-b border-border bg-black/40 px-3 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            Show image
          </button>
        )}

        {recipe.tags && recipe.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pt-4">
            {recipe.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                {tag}
              </Badge>
            ))}
          </div>
        )}

        <div className="border-b border-border bg-black/40 p-4">
          <SectionHeader
            title="Ingredients"
            checkedCount={checkedIngredients.size}
            totalCount={ingredients.length}
            label="used"
          >
            <PortionControl scale={scale} onDecrement={onDecrement} onIncrement={onIncrement} />
          </SectionHeader>
          <div className="space-y-1">
            {ingredients.map((ingredient, index) =>
              renderIngredient(ingredient, index, scale, checkedIngredients, onToggleIngredient)
            )}
          </div>
        </div>

        <div className="bg-black/40 p-4 pb-20">
          <SectionHeader
            title="Instructions"
            checkedCount={checkedInstructions.size}
            totalCount={instructions.length}
            label="steps done"
          />
          <div className="space-y-4">
            {instructions.map((instruction, index) =>
              renderInstruction(instruction, index, checkedInstructions, onToggleInstruction)
            )}
          </div>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-black px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          {recipe.link && (
            <Button
              variant="ghost"
              size="sm"
              className="h-10 text-white hover:bg-zinc-800"
              asChild
            >
              <a href={recipe.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-1.5 h-4 w-4" />
                Original
              </a>
            </Button>
          )}
          {hasProgress && (
            <Button
              variant="outline"
              size="sm"
              onClick={onClearProgress}
              className={cn("h-10", CLEAR_PROGRESS_CLASSES)}
            >
              Clear Progress
            </Button>
          )}
        </div>
        <Button size="sm" onClick={onAddToList} className="h-10">
          <ShoppingCart className="mr-1.5 h-4 w-4" />
          Add to List
        </Button>
      </div>
    </>
  );
}

// ─── Desktop layout ────────────────────────────────────────────────────────────

interface DesktopRecipeViewProps extends MobileRecipeViewProps {
  panelState: ReturnType<typeof usePanelResize>;
}

function DesktopRecipeView({
  recipe,
  imageVisible,
  onHideImage,
  onShowImage,
  scale,
  onDecrement,
  onIncrement,
  ingredients,
  instructions,
  checkedIngredients,
  checkedInstructions,
  onToggleIngredient,
  onToggleInstruction,
  hasProgress,
  onClearProgress,
  onAddToList,
  panelState,
}: DesktopRecipeViewProps) {
  const {
    containerRef,
    leftPanelRef,
    horizontalDividerRef,
    verticalDividerRef,
    leftPanelWidth,
    imageHeight,
    isDraggingHorizontal,
    isDraggingVertical,
  } = panelState;

  return (
    <>
      <div ref={containerRef} className="relative flex flex-1 min-h-0 pb-14">
        {/* Left Panel */}
        <div
          ref={leftPanelRef}
          className={cn(
            "relative flex flex-col border-r border-border min-h-0",
            !isDraggingHorizontal && "transition-[width] duration-150 ease-out"
          )}
          style={{ width: `${leftPanelWidth}%` }}
        >
          <div
            className={cn(
              "relative flex-shrink-0 overflow-hidden",
              !isDraggingVertical && "transition-[height] duration-300 ease-in-out"
            )}
            style={{ height: imageVisible ? `${imageHeight}%` : 0 }}
          >
            <Image
              src={recipe.imageUrl}
              alt={`Image of ${recipe.name}`}
              fill
              priority
              sizes={`${leftPanelWidth}vw`}
              className="object-cover"
            />
            <HideImageButton onHide={onHideImage} />
          </div>

          {imageVisible && (
            <div
              ref={verticalDividerRef}
              className={cn(
                "relative z-10 flex h-1 flex-shrink-0 cursor-row-resize items-center justify-center bg-border transition-colors hover:bg-primary/50",
                isDraggingVertical && "bg-primary"
              )}
              style={{ userSelect: "none" }}
            >
              <div className="absolute inset-x-0 -bottom-2 -top-2" />
              <GripHorizontal className="h-3 w-3 text-muted-foreground" />
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col bg-black/40 p-4">
            {!imageVisible && (
              <button
                type="button"
                onClick={onShowImage}
                className="mb-3 flex flex-shrink-0 self-end items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronDown className="h-3.5 w-3.5" />
                Show image
              </button>
            )}
            {recipe.tags && recipe.tags.length > 0 && (
              <div className="mb-4 flex flex-shrink-0 flex-wrap gap-1.5">
                {recipe.tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
            <SectionHeader
              title="Ingredients"
              checkedCount={checkedIngredients.size}
              totalCount={ingredients.length}
              label="used"
            >
              <PortionControl scale={scale} onDecrement={onDecrement} onIncrement={onIncrement} />
            </SectionHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="space-y-2.5">
                {ingredients.map((ingredient, index) =>
                  renderIngredient(ingredient, index, scale, checkedIngredients, onToggleIngredient)
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Horizontal Divider */}
        <div
          ref={horizontalDividerRef}
          className={cn(
            "relative z-10 flex w-1 flex-shrink-0 cursor-col-resize items-center justify-center bg-border transition-colors hover:bg-primary/50",
            isDraggingHorizontal && "bg-primary"
          )}
          style={{ userSelect: "none" }}
        >
          <div className="absolute inset-y-0 -left-2 -right-2" />
          <GripVertical className="h-3 w-3 text-muted-foreground" />
        </div>

        {/* Right Panel */}
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            !isDraggingHorizontal && "transition-[width] duration-150 ease-out"
          )}
          style={{ width: `${100 - leftPanelWidth}%` }}
        >
          <div className="flex min-h-0 flex-1 flex-col bg-black/40 p-4">
            <SectionHeader
              title="Instructions"
              checkedCount={checkedInstructions.size}
              totalCount={instructions.length}
              label="steps done"
            />
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="space-y-4">
                {instructions.map((instruction, index) =>
                  renderInstruction(instruction, index, checkedInstructions, onToggleInstruction)
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-between border-t border-border bg-black px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          {recipe.link && (
            <Button
              variant="ghost"
              className="h-8 text-sm text-white hover:bg-zinc-800"
              asChild
            >
              <a href={recipe.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                View Original
              </a>
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {hasProgress && (
            <Button
              variant="outline"
              onClick={onClearProgress}
              className={cn("h-8 text-sm", CLEAR_PROGRESS_CLASSES)}
            >
              Clear Progress
            </Button>
          )}
          <Button onClick={onAddToList} className="h-8 text-sm">
            <ShoppingCart className="mr-1.5 h-4 w-4" />
            Add to List
          </Button>
        </div>
      </div>
    </>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function FullImagePage({
  id,
  initialRecipe,
  loadingFallback,
}: FullPageImageViewProps) {
  const [showAddToList, setShowAddToList] = useState(false);
  const [imageVisible, setImageVisible] = useState(true);
  const [scale, setScale] = useState(1);
  const decrementScale = useCallback(() => setScale((s) => Math.max(1, s - 1)), []);
  const incrementScale = useCallback(() => setScale((s) => Math.min(8, s + 1)), []);
  const isMobile = useIsMobile();
  const panelState = usePanelResize();

  const {
    checkedIngredients,
    checkedInstructions,
    setCheckedIngredients,
    setCheckedInstructions,
    clearProgress,
  } = useRecipeProgress(id);

  const hasProgress = checkedIngredients.size > 0 || checkedInstructions.size > 0;

  const { recipe, error, isLoading } = useRecipeQuery(id, initialRecipe);
  const displayRecipe = recipe;

  const toggleIngredient = useCallback(
    (index: number) => {
      setCheckedIngredients(toggleSetItem(checkedIngredients, index));
    },
    [checkedIngredients, setCheckedIngredients]
  );

  const toggleInstruction = useCallback(
    (index: number) => {
      setCheckedInstructions(toggleSetItem(checkedInstructions, index));
    },
    [checkedInstructions, setCheckedInstructions]
  );

  if (isLoading && !displayRecipe) {
    if (loadingFallback) {
      return <>{loadingFallback}</>;
    }
    return (
      <div className="h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" fullHeight={false} />
      </div>
    );
  }

  if (error && !displayRecipe) {
    return <div>Failed to load recipe.</div>;
  }

  if (!displayRecipe) {
    return <div>Recipe not found.</div>;
  }

  const ingredients = displayRecipe.ingredients
    .split("\n")
    .filter((line) => line.trim() !== "");
  const instructions = displayRecipe.instructions
    .split("\n")
    .filter((line) => line.trim() !== "");

  const sharedProps: MobileRecipeViewProps = {
    recipe: displayRecipe,
    imageVisible,
    onHideImage: () => setImageVisible(false),
    onShowImage: () => setImageVisible(true),
    scale,
    onDecrement: decrementScale,
    onIncrement: incrementScale,
    ingredients,
    instructions,
    checkedIngredients,
    checkedInstructions,
    onToggleIngredient: toggleIngredient,
    onToggleInstruction: toggleInstruction,
    hasProgress,
    onClearProgress: clearProgress,
    onAddToList: () => setShowAddToList(true),
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {isMobile ? (
        <MobileRecipeView {...sharedProps} />
      ) : (
        <DesktopRecipeView {...sharedProps} panelState={panelState} />
      )}
      <AddToListModal
        isOpen={showAddToList}
        onClose={() => setShowAddToList(false)}
        ingredients={ingredients}
        recipeId={displayRecipe.id}
        recipeName={displayRecipe.name}
      />
    </div>
  );
}
