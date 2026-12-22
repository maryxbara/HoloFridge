/**
 * TanStack Query hooks for recipe-related data fetching.
 * These replace manual apiClient.get() + useState + useEffect patterns
 * with automatic caching, deduplication, and background refetching.
 */

import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import {
  getRecipeFilters,
  searchRecipeLibrary,
  getRecipeLibraryById,
  getRecipeTierStats,
  type RecipeLibrarySearchParams,
} from '@/services/recipeLibraryApi';

export const recipeKeys = {
  all: ['recipes'] as const,
  filters: () => [...recipeKeys.all, 'filters'] as const,
  tierStats: () => [...recipeKeys.all, 'tierStats'] as const,
  search: (params: RecipeLibrarySearchParams) => [...recipeKeys.all, 'search', params] as const,
  detail: (id: string, lang?: string) => [...recipeKeys.all, 'detail', id, lang] as const,
};

export function useRecipeFilters() {
  const token = useAuthStore((s) => s.session?.access_token);
  return useQuery({
    queryKey: recipeKeys.filters(),
    queryFn: () => getRecipeFilters(token),
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}

export function useRecipeTierStats() {
  const token = useAuthStore((s) => s.session?.access_token);
  return useQuery({
    queryKey: recipeKeys.tierStats(),
    queryFn: () => getRecipeTierStats(token),
    staleTime: 10 * 60 * 1000,
  });
}

export function useRecipeSearch(params: RecipeLibrarySearchParams, enabled = true) {
  const token = useAuthStore((s) => s.session?.access_token);
  return useQuery({
    queryKey: recipeKeys.search(params),
    queryFn: () => searchRecipeLibrary(params, token),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useRecipeDetail(id: string, lang?: string) {
  const token = useAuthStore((s) => s.session?.access_token);
  return useQuery({
    queryKey: recipeKeys.detail(id, lang),
    queryFn: () => getRecipeLibraryById(id, token, lang),
    enabled: !!id,
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}

export function useInfiniteRecipeSearch(params: Omit<RecipeLibrarySearchParams, 'cursor'>) {
  const token = useAuthStore((s) => s.session?.access_token);
  return useInfiniteQuery({
    queryKey: [...recipeKeys.all, 'infinite', params],
    queryFn: ({ pageParam }) =>
      searchRecipeLibrary({ ...params, cursor: pageParam as string | undefined }, token),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor ?? undefined : undefined,
    staleTime: 5 * 60 * 1000,
  });
}
