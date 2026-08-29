/** Shared Users roster filter/sort URL params (safe for server + client). */

export const USER_SORT_OPTIONS = [
  { value: "name-asc", label: "A–Z" },
  { value: "name-desc", label: "Z–A" },
  { value: "created-desc", label: "Latest → Oldest" },
  { value: "created-asc", label: "Oldest → Latest" },
] as const;

export type UserSortValue = (typeof USER_SORT_OPTIONS)[number]["value"];

export const DEFAULT_USER_SORT: UserSortValue = "name-asc";

export const USER_SORT_VALUES = new Set<string>(
  USER_SORT_OPTIONS.map((o) => o.value),
);

export function resolveUserSort(raw: string | undefined): UserSortValue {
  if (raw && USER_SORT_VALUES.has(raw)) return raw as UserSortValue;
  return DEFAULT_USER_SORT;
}

export function orderByForUserSort(sort: UserSortValue) {
  switch (sort) {
    case "name-asc":
      return [{ albionName: "asc" as const }];
    case "name-desc":
      return [{ albionName: "desc" as const }];
    case "created-desc":
      return [{ createdAt: "desc" as const }];
    case "created-asc":
      return [{ createdAt: "asc" as const }];
  }
}
