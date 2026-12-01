"use client";

import { authClient } from "~/lib/auth-client";
import {
  Plus,
  Search,
  ShoppingCart,
  Calendar,
  LogOut,
  ArrowLeft,
  Edit,
  Menu,
  Printer,
  X,
} from "lucide-react";
import { RecipeTimer } from "~/components/recipe-timer/RecipeTimer";
import { IconHeart } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useSearch, useHeaderContext, useSession } from "~/providers";
import { useFavoriteToggle } from "~/hooks/useFavoriteToggle";
import { cn } from "~/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Drawer } from "~/components/ui/drawer";

const Modal = dynamic(() => import("./Modal").then((mod) => mod.Modal), {
  ssr: false,
  loading: () => null,
});

const AddRecipe = dynamic(() => import("./AddRecipe"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="h-32 w-32 animate-spin rounded-full border-b-4 border-t-4 border-red-800" />
    </div>
  ),
});

interface HeaderConfig {
  hidden: boolean;
  showBackButton: boolean;
  backDestination: string;
  title: string | null;
  showLogo: boolean;
  showSearch: boolean;
  showNav: boolean;
  showUserMenu: boolean;
  showRecipeActions: boolean;
}

function getHeaderConfig(pathname: string | null): HeaderConfig {
  // Auth pages - no header
  if (pathname?.startsWith("/sign-") || pathname === "/sso-callback") {
    return {
      hidden: true,
      showBackButton: false,
      backDestination: "/",
      title: null,
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: false,
      showRecipeActions: false,
    };
  }

  // Home page - full header
  if (pathname === "/") {
    return {
      hidden: false,
      showBackButton: false,
      backDestination: "/",
      title: null,
      showLogo: true,
      showSearch: true,
      showNav: true,
      showUserMenu: true,
      showRecipeActions: false,
    };
  }

  // Add Recipe
  if (pathname === "/add") {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: "Add Recipe",
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: true,
      showRecipeActions: false,
    };
  }

  // Edit Recipe
  if (pathname?.startsWith("/edit/")) {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: "Edit Recipe",
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: true,
      showRecipeActions: false,
    };
  }

  if (pathname === "/meal-planner") {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: "Meal Planner",
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: true,
      showRecipeActions: false,
    };
  }

  // Shopping Lists
  if (pathname === "/shopping-lists") {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: "Shopping Lists",
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: true,
      showRecipeActions: false,
    };
  }

  // Print page - render but print:hidden
  if (pathname?.startsWith("/print/")) {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: "Print Recipe",
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: false,
      showRecipeActions: false,
    };
  }

  // Image viewer - show recipe actions
  if (pathname?.startsWith("/img/")) {
    return {
      hidden: false,
      showBackButton: true,
      backDestination: "/",
      title: null, // Will use recipe name from context
      showLogo: false,
      showSearch: false,
      showNav: false,
      showUserMenu: true,
      showRecipeActions: true,
    };
  }

  // Default - minimal header
  return {
    hidden: false,
    showBackButton: false,
    backDestination: "/",
    title: null,
    showLogo: true,
    showSearch: false,
    showNav: false,
    showUserMenu: true,
    showRecipeActions: false,
  };
}

type SessionUser = { user: { name?: string | null; email?: string | null } };

function getUserInitials(session: SessionUser): string {
  if (session.user.name) {
    const names = session.user.name.trim().split(/\s+/);
    if (names.length >= 2) {
      return `${names[0]![0]?.toUpperCase()}${names[names.length - 1]![0]?.toUpperCase()}`;
    }
    return names[0]![0]?.toUpperCase() ?? "U";
  }
  if (session.user.email) {
    return session.user.email[0]?.toUpperCase() ?? "U";
  }
  return "U";
}

// Syncs the --grid-offset CSS variable to the header element's rendered height.
function useHeaderGridOffset(
  enabled: boolean,
  headerRef: { current: HTMLElement | null },
  pathname: string | null,
) {
  useEffect(() => {
    if (!enabled) {
      document.documentElement.style.setProperty("--grid-offset", "0px");
      return;
    }
    const update = () => {
      document.documentElement.style.setProperty(
        "--grid-offset",
        headerRef.current ? `${headerRef.current.offsetHeight}px` : "0px",
      );
    };
    const id = setTimeout(update, 0);
    window.addEventListener("resize", update);
    return () => {
      clearTimeout(id);
      window.removeEventListener("resize", update);
    };
  }, [enabled, headerRef, pathname]);
}

function RecipeActions({ recipeData }: { recipeData: { id: number; name: string; favorite: boolean } }) {
  const router = useRouter();
  const { toggleFavorite } = useFavoriteToggle();
  const favoriteLabel = recipeData.favorite ? "Remove from favorites" : "Add to favorites";
  return (
    <div className="flex flex-shrink-0 items-center gap-0 sm:gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push(`/edit/${recipeData.id}`)}
            className="h-9 w-9 text-white hover:bg-zinc-800 sm:h-11 sm:w-11"
            aria-label="Edit recipe"
          >
            <Edit className="h-4 w-4 sm:h-5 sm:w-5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Edit recipe</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => toggleFavorite(recipeData)}
            className="h-9 w-9 text-white hover:bg-zinc-800 sm:h-11 sm:w-11"
            aria-label={favoriteLabel}
          >
            <IconHeart
              className={cn(
                "h-4 w-4 sm:h-5 sm:w-5 transition-colors duration-300",
                recipeData.favorite
                  ? "text-destructive fill-current"
                  : "text-white"
              )}
              strokeWidth={2}
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{favoriteLabel}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => window.print()}
            className="h-9 w-9 text-white hover:bg-zinc-800 sm:h-11 sm:w-11"
            aria-label="Print recipe"
          >
            <Printer className="h-4 w-4 sm:h-5 sm:w-5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Print recipe</TooltipContent>
      </Tooltip>
      <RecipeTimer />
    </div>
  );
}

function UserMenu({ session }: { session: SessionUser }) {
  const router = useRouter();
  const handleSignOut = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-700 text-sm font-medium text-white transition-colors hover:bg-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-500 focus:ring-offset-2 focus:ring-offset-zinc-900"
          aria-label="User menu"
        >
          {getUserInitials(session)}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none">
              {session.user.name || "User"}
            </p>
            {session.user.email && (
              <p className="text-xs leading-none text-muted-foreground">
                {session.user.email}
              </p>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          className="cursor-pointer text-red-400 focus:bg-red-950/20 focus:text-red-300"
        >
          <LogOut className="mr-2 h-4 w-4" />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DesktopNav({ onAddRecipe }: { onAddRecipe: () => void }) {
  return (
    <div className="hidden items-center gap-4 md:flex">
      <Button onClick={onAddRecipe} className="flex items-center gap-2">
        <Plus className="h-4 w-4" />
        Add Recipe
      </Button>
      <Button asChild variant="outline" className="flex items-center gap-2">
        <Link href="/meal-planner">
          <Calendar className="h-4 w-4" />
          Meal Planner
        </Link>
      </Button>
      <Button asChild variant="outline" className="flex items-center gap-2">
        <Link href="/shopping-lists">
          <ShoppingCart className="h-4 w-4" />
          Shopping Lists
        </Link>
      </Button>
    </div>
  );
}

function MobileSearch() {
  const { searchTerm, setSearchTerm } = useSearch();
  const pathname = usePathname();
  const [isExpanded, setIsExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsExpanded(false);
  }, [pathname]);

  useEffect(() => {
    if (isExpanded && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isExpanded]);

  return (
    <div className="md:hidden">
      {isExpanded ? (
        <div className="relative flex items-center">
          <Input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onBlur={() => {
              // Delay to allow click events to fire
              setTimeout(() => setIsExpanded(false), 150);
            }}
            placeholder="Search recipes..."
            className="w-[200px] pl-9 pr-9 placeholder:text-zinc-400 focus-visible:ring-zinc-600"
          />
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setIsExpanded(false);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1"
            aria-label="Close search"
          >
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        </div>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsExpanded(true)}
          className="h-11 w-11 text-white hover:bg-zinc-800"
          aria-label="Search"
        >
          <Search className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}

function DesktopSearch() {
  const { searchTerm, setSearchTerm } = useSearch();
  const [isFocused, setIsFocused] = useState(false);
  return (
    <div className="relative hidden md:block">
      <Input
        type="text"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={isFocused ? "Search recipes..." : "Search"}
        className="w-32 pl-9 transition-[width] duration-300 placeholder:text-zinc-400 focus:w-72 lg:focus:w-80"
      />
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
    </div>
  );
}

interface MobileNavDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddRecipe: () => void;
  isModalOpen: boolean;
  onCloseModal: () => void;
}

function MobileNavDrawer({
  isOpen,
  onOpenChange,
  onAddRecipe,
  isModalOpen,
  onCloseModal,
}: MobileNavDrawerProps) {
  return (
    <>
      <Drawer open={isOpen} onOpenChange={onOpenChange} side="left">
        <nav className="flex flex-col p-6 pt-12">
          <div className="mb-6 flex items-center gap-3">
            <Image
              src="/recipe_vault_image.svg"
              alt="Recipe Vault"
              width={32}
              height={32}
            />
            <span className="text-lg font-semibold">Recipe Vault</span>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              onClick={onAddRecipe}
              className="h-12 w-full justify-start gap-3 text-base"
            >
              <Plus className="h-5 w-5" />
              Add Recipe
            </Button>
            <Button
              asChild
              variant="ghost"
              className="h-12 w-full justify-start gap-3 text-base"
            >
              <Link href="/meal-planner" onClick={() => onOpenChange(false)}>
                <Calendar className="h-5 w-5" />
                Meal Planner
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="h-12 w-full justify-start gap-3 text-base"
            >
              <Link href="/shopping-lists" onClick={() => onOpenChange(false)}>
                <ShoppingCart className="h-5 w-5" />
                Shopping Lists
              </Link>
            </Button>
          </div>
        </nav>
      </Drawer>
      {isModalOpen && (
        <Modal onClose={onCloseModal}>
          <AddRecipe onSuccess={onCloseModal} />
        </Modal>
      )}
    </>
  );
}

interface HeaderLeftProps {
  config: HeaderConfig;
  recipeData: { id: number; name: string; favorite: boolean } | null;
  onBack: () => void;
  onOpenDrawer: () => void;
}

function HeaderLeft({ config, recipeData, onBack, onOpenDrawer }: HeaderLeftProps) {
  const displayTitle =
    config.showRecipeActions && recipeData ? recipeData.name : config.title;
  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3 md:gap-4">
      {config.showBackButton && (
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md hover:bg-accent"
          aria-label="Go back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}

      {/* Mobile hamburger menu - left side, visible below md */}
      {config.showNav && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenDrawer}
          className="h-11 w-11 text-white hover:bg-zinc-800 md:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-6 w-6" />
        </Button>
      )}

      {config.showLogo && (
        <Link href="/" className="flex h-11 min-w-[44px] items-center gap-2">
          <Image
            src="/recipe_vault_image.svg"
            alt="Recipe Vault Icon"
            width={28}
            height={28}
            className="flex-shrink-0"
          />
          <span className="hidden text-white hover:underline sm:inline">
            Recipe Vault
          </span>
        </Link>
      )}

      {displayTitle && (
        <h1 className="min-w-0 truncate text-base font-bold sm:text-lg">
          {displayTitle}
        </h1>
      )}

      {config.showRecipeActions && recipeData && (
        <RecipeActions recipeData={recipeData} />
      )}
    </div>
  );
}

interface HeaderRightProps {
  config: HeaderConfig;
  session: SessionUser;
  onAddRecipe: () => void;
}

function HeaderRight({ config, session, onAddRecipe }: HeaderRightProps) {
  return (
    <div className="flex flex-shrink-0 items-center gap-2 sm:gap-3 md:gap-4">
      {config.showSearch && <MobileSearch />}
      {config.showSearch && <DesktopSearch />}
      {config.showNav && <DesktopNav onAddRecipe={onAddRecipe} />}
      {config.showUserMenu && <UserMenu session={session} />}
    </div>
  );
}

interface HeaderBarProps {
  config: HeaderConfig;
  session: SessionUser;
  recipeData: { id: number; name: string; favorite: boolean } | null;
  headerRef: { current: HTMLElement | null };
  onBack: () => void;
  onOpenDrawer: () => void;
  onAddRecipe: () => void;
}

function HeaderBar({
  config,
  session,
  recipeData,
  headerRef,
  onBack,
  onOpenDrawer,
  onAddRecipe,
}: HeaderBarProps) {
  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-10 flex items-center justify-between border-b bg-black px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-xl font-semibold print:hidden sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
    >
      <HeaderLeft
        config={config}
        recipeData={recipeData}
        onBack={onBack}
        onOpenDrawer={onOpenDrawer}
      />
      <HeaderRight config={config} session={session} onAddRecipe={onAddRecipe} />
    </header>
  );
}

export function Header() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNavDrawerOpen, setIsNavDrawerOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const { recipeData } = useHeaderContext();
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const config = getHeaderConfig(pathname);

  useHeaderGridOffset(!config.hidden && !!session, headerRef, pathname);

  useEffect(() => {
    setIsNavDrawerOpen(false);
  }, [pathname]);

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(config.backDestination);
    }
  };

  const handleOpenModal = () => setIsModalOpen(true);
  const handleCloseModal = () => setIsModalOpen(false);

  const handleOpenModalFromDrawer = () => {
    setIsNavDrawerOpen(false);
    // Small delay to let drawer close animation start
    setTimeout(() => setIsModalOpen(true), 150);
  };

  if (config.hidden || !session) {
    return null;
  }

  return (
    <>
      <HeaderBar
        config={config}
        session={session}
        recipeData={recipeData}
        headerRef={headerRef}
        onBack={handleBack}
        onOpenDrawer={() => setIsNavDrawerOpen(true)}
        onAddRecipe={handleOpenModal}
      />
      {config.showNav && (
        <MobileNavDrawer
          isOpen={isNavDrawerOpen}
          onOpenChange={setIsNavDrawerOpen}
          onAddRecipe={handleOpenModalFromDrawer}
          isModalOpen={isModalOpen}
          onCloseModal={handleCloseModal}
        />
      )}
    </>
  );
}
