import { useState, useSyncExternalStore } from "react";
import cassetteLabels from "@/data/filmCassetteLabels.json";
import {
  combinedFilmCatalogue,
  type FilmCatalogueEntry,
} from "@/lib/filmCatalogue";

export type VideoNightFilm = FilmCatalogueEntry & { still: string };

export function filmWithStill(id: number): VideoNightFilm {
  const film = combinedFilmCatalogue.find((entry) => entry.id === id);
  if (!film) throw new Error("Missing video night film " + id);
  const still =
    id === 13398
      ? "/VHS/program/cassette-labels/13398.jpg"
      : (cassetteLabels[film.coverImage as keyof typeof cassetteLabels] ??
        film.coverImage);

  return { ...film, still };
}

function lineup(
  first: number,
  ...rest: [number, number, number, number, number]
) {
  return [filmWithStill(first), ...rest.map(filmWithStill)] as const;
}

const themes = ["Midnatt", "Skrekk", "Jul"] as const;
type Theme = (typeof themes)[number];

const filmsByTheme = {
  // Blade Runner, Alien, The Lighthouse, In the Mood for Love, 2001, Pulp Fiction
  Midnatt: lineup(78, 348, 503919, 843, 62, 680),
  // House, The Wicker Man, The Innocents, Lake Mungo, Jacob's Ladder, Carrie
  Skrekk: lineup(25623, 16307, 16372, 27374, 2291, 7340),
  // Tokyo Godfathers, Gremlins, Brazil, The Nightmare Before Christmas, Fargo, Rare Exports
  Jul: lineup(13398, 927, 68, 9479, 275, 48395),
};

// Fixed demo results, independent of both club data and the visitor's live votes.
function screening(
  date: string,
  participatingDevices: number,
  results: [number, number][],
) {
  const ranking = results.map(([id, votes]) => {
    const film = filmWithStill(id);
    return { film, votes, tmdbVoteAverage: film.tmdbVoteAverage };
  });
  return {
    date,
    film: ranking[0]!.film,
    ranking,
    stats: {
      totalVotes: ranking.reduce((sum, entry) => sum + entry.votes, 0),
      participatingDevices,
      lastVoteAt: null,
    },
  };
}

const history = [
  screening("2026-12-10", 21, [
    [13398, 12],
    [927, 12],
    [68, 9],
    [9479, 7],
    [275, 5],
    [48395, 3],
  ]),
  screening("2026-10-29", 16, [
    [36095, 11],
    [9539, 8],
    [16372, 7],
    [25623, 5],
    [16307, 4],
    [27374, 2],
  ]),
  screening("2026-09-22", 24, [
    [10227, 16],
    [503919, 13],
    [348, 11],
    [78, 8],
    [843, 6],
    [62, 4],
    [680, 1],
  ]),
];

type Selections = Record<Theme, ReadonlySet<number>>;

const emptySelections: Selections = {
  Midnatt: new Set(),
  Skrekk: new Set(),
  Jul: new Set(),
};

function readSelections(storageKey: string): Selections {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(storageKey) ?? "null",
    );
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return emptySelections;
    }

    const stored = value as Partial<Record<Theme, unknown>>;
    const selections = { ...emptySelections };

    for (const theme of themes) {
      const ids = stored[theme];
      if (Array.isArray(ids)) {
        selections[theme] = new Set(
          ids.filter((id): id is number =>
            filmsByTheme[theme].some((film) => film.id === id),
          ),
        );
      }
    }

    return selections;
  } catch {
    return emptySelections;
  }
}

function createSelectionStore(storageKey: string) {
  let selections: Selections | undefined;
  const listeners = new Set<() => void>();
  const getSnapshot = () => (selections ??= readSelections(storageKey));

  return {
    getSnapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(theme: Theme, edit: (votes: Set<number>) => void) {
      const current = getSnapshot();
      const votes = new Set(current[theme]);
      edit(votes);
      selections = { ...current, [theme]: votes };

      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({
            Midnatt: [...selections.Midnatt],
            Skrekk: [...selections.Skrekk],
            Jul: [...selections.Jul],
          }),
        );
      } catch {
        // The demo still works with in-memory votes when storage is unavailable.
      }

      for (const listener of listeners) listener();
    },
  };
}

export function useVideoNight(clubSlug?: string) {
  const [themeIndex, setThemeIndex] = useState(0);
  const [store] = useState(() =>
    createSelectionStore(
      clubSlug
        ? "filmklubb:videokvelden:examples:" + clubSlug
        : "filmklubb:videokvelden:demo:votes",
    ),
  );
  const selections = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => emptySelections,
  );
  const theme = themes[themeIndex] ?? themes[0];
  const films = filmsByTheme[theme];
  const selected = selections[theme];
  // Every film starts level. Set iteration preserves the order votes were added.
  const latestVote = [...selected].at(-1);
  const leader = films.find((film) => film.id === latestVote) ?? films[0];

  function toggle(id: number) {
    if (films.some((film) => film.id === id)) {
      store.update(theme, (votes) => {
        if (!votes.delete(id)) votes.add(id);
      });
    }
  }

  function reset() {
    store.update(theme, (votes) => votes.clear());
  }

  function cycleTheme() {
    setThemeIndex((index) => (index + 1) % themes.length);
  }

  return { films, selected, leader, toggle, reset, history, theme, cycleTheme };
}

export const exampleFilms=filmsByTheme.Midnatt;
export const exampleHistory=history;
