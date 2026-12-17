import { useRouter } from "next/router";
import Head from "next/head";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEventHandler,
} from "react";
import { FilmRoundRanking } from "@/components/FilmRoundRanking";
import { FilmRoundStats } from "@/components/FilmRoundStats";
import { FilmResultSpine } from "@/components/FilmResultSpine";
import { TicketPrinter } from "@/components/TicketPrinter";
import { VhsCaseArtwork } from "@/components/VhsCaseArtwork";
import { VideoNightTv, lookupTrailer } from "@/components/VideoNightTv";
import { withBasePath } from "@/lib/basePath";
import { makeFilmTicket } from "@/lib/filmTicket";
import { useCaseDrag } from "@/lib/useCaseDrag";
import program from "@/styles/filmClubProgram.module.css";
import { useLeaderMotion } from "@/lib/useLeaderMotion";
import { useVideoNight, type VideoNightFilm } from "@/lib/useVideoNight";
import materials from "@/styles/videoCaseMaterials.module.css";
import s from "@/styles/videoNight.module.css";

import { BloodDrips } from "@/components/BloodDrips";
import { StaticFilmTv } from "@/components/NextFilmTv";
import {
  fetchFilmClubHistory,
  type FilmRoundSnapshot,
} from "@/lib/filmRoundClient";
import { getRoundArtwork } from "@/lib/filmClubProgramme";
import { filmWithStill } from "@/lib/useVideoNight";
import type { LiveWall } from "@/components/FilmVoteWall";
import { combinedFilmCatalogue } from "@/lib/filmCatalogue";

type ArchiveItem = Pick<FilmRoundSnapshot, "ranking" | "stats"> & {
  film: VideoNightFilm;
  date: string;
  ticket?: FilmRoundSnapshot["ticket"];
  blood?: boolean;
};

function useArchive(clubSlug?: string) {
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!clubSlug) return;
    const controller = new AbortController();
    void fetchFilmClubHistory(clubSlug, controller.signal)
      .then((entries) => {
        if (controller.signal.aborted) return;
        setItems(
          entries.flatMap(({ snapshot }) => {
            const first = snapshot.ranking[0];
            if (!first) return [];
            const original = combinedFilmCatalogue.find(
              (f) => f.id === first.film.id,
            );
            const film = {
              tmdbVoteAverage: first.tmdbVoteAverage ?? 0,
              trailerYoutubeId: "",
              ...original,
              ...first.film,
              still: snapshot.ticket?.image ?? first.film.coverImage,
            };
            return [
              {
                film,
                date: new Date(snapshot.scheduledAt).toLocaleDateString(
                  "sv-SE",
                  { timeZone: "Europe/Oslo" },
                ),
                ranking: snapshot.ranking,
                stats: snapshot.stats,
                ticket: snapshot.ticket,
                blood: getRoundArtwork(snapshot.boardId).blood,
              },
            ];
          }),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [clubSlug]);
  return { items, failed };
}

type Screening = {
  film: VideoNightFilm;
  date?: string;
  ticket?: FilmRoundSnapshot["ticket"];
};

function displayDate(date: string) {
  return date.split("-").reverse().join(".");
}

const symbols = {
  play: "M6 4v16l14-8z",
  stop: "M5 5h14v14H5z",
  ticket:
    "M2 5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4ZM15 7v2h1V7zm0 4v2h1v-2zm0 4v2h1v-2z",
};

function Key({
  icon,
  label,
  onClick,
}: {
  icon: keyof typeof symbols;
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={s.key}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fillRule="evenodd" fill="currentColor" d={symbols[icon]} />
      </svg>
    </button>
  );
}

function Ticket({
  film,
  date,
  ticket: actual,
  close,
}: Screening & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ticket = makeFilmTicket(film, String(film.id).padStart(5, "0"));
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function dismiss() {
    // Return focus before unmounting and re-enable Escape in the same action.
    dialog.current?.close();
    close();
  }
  return (
    <dialog
      ref={dialog}
      className={s.ticket}
      aria-label={"Billett til " + film.title}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <button aria-label="Lukk billetten" type="button" onClick={dismiss}>
        ×
      </button>
      <TicketPrinter
        ticket={
          actual ?? {
            ...ticket,
            image: film.still,
            logo: ticket.logoFallback,
            date: date ?? new Date().toLocaleDateString("sv-SE"),
            time: date ? "16:00" : "23:59",
            venue: "Filmklubben",
            note: date ? "TIDLIGERE VIST" : "PRØVEVISNING",
          }
        }
      />
    </dialog>
  );
}

export default function VideoNight({
  clubSlug,
  live,
  date,
}: {
  clubSlug?: string;
  live?: LiveWall;
  date?: string;
}) {
  const { query } = useRouter();
  const [failed, setFailed] = useState(false);
  const simple =
    query.visning === "enkel" ||
    failed ||
    typeof IntersectionObserver === "undefined" ||
    typeof ResizeObserver === "undefined" ||
    !window.CSS?.supports("transform-style", "preserve-3d") ||
    !document.createElement("video").canPlayType?.("video/mp4");
  const demo = useVideoNight(clubSlug);
  const { theme } = demo;
  const { selected, toggle } = live ?? demo;
  const archive = useArchive(clubSlug);
  const history: ArchiveItem[] = clubSlug ? archive.items : demo.history;
  const films = live ? live.films.map((f) => filmWithStill(f.id)) : demo.films;
  const leader = live
    ? (films.find((f) => f.id === live.leaderId) ?? films[0])
    : demo.leader;
  const [printing, setPrinting] = useState<Screening | null>(null);
  const [playing, setPlaying] = useState(true);
  const [preview, setPreview] = useState<Screening | null>(null);
  const film = preview?.film ?? leader;
  const channel = theme === "Midnatt" ? 0 : theme === "Skrekk" ? 1 : 2;
  // Keep the original slot for each edition, even when its rank changes.
  const voteOrder = [...selected].reverse();
  const shelf = useLeaderMotion(
    leader.id,
    theme,
    live ? films.map((f) => f.id).join(",") : voteOrder.join(","),
  );
  const ranked = films
    .map((movie, index) => ({
      movie,
      stock: live ? movie.id % 6 : (index + 2 * channel) % 6,
      rank: live
        ? index
        : selected.has(movie.id)
          ? voteOrder.indexOf(movie.id)
          : films.length + index,
    }))
    .sort((a, b) => a.rank - b.rank);

  function followLeader() {
    setPreview(null);
    setPlaying(true);
  }
  function previewFilm(id: number) {
    const movie = films.find((f) => f.id === id);
    if (!movie) return;
    setPreview({ film: movie });
    setPlaying(true);
  }
  const { tvRef, bind, cancel } = useCaseDrag(previewFilm, (id) => {
    if (!simple) void lookupTrailer(id);
  });
  const [openDate, setOpenDate] = useState<string | null>(null);
  const openScreening = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    if (!openDate) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    openScreening.current?.scrollIntoView({
      block: "start",
      behavior: reduced ? "instant" : "smooth",
    });
  }, [openDate]);
  const archiveTrigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    // Keep keyboard focus with the preview and restore it when the TV closes.
    const trigger = archiveTrigger.current;
    if (!trigger) return;
    if (preview?.date) {
      tvRef.current?.querySelector("button")?.focus({ preventScroll: true });
    } else {
      archiveTrigger.current = null;
      if (document.activeElement === document.body) trigger.focus();
    }
  }, [preview, tvRef]);
  useLayoutEffect(() => {
    if (!preview || printing) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) followLeader();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [preview, printing]);
  const onFailure = useCallback(() => {
    setFailed(true);
  }, []);
  function play() {
    if (preview) {
      followLeader();
      return;
    }
    setPlaying(!playing);
  }
  function replay(screening: Screening) {
    cancel();
    if (preview?.date === screening.date) {
      followLeader();
      return;
    }
    setPreview(screening);
    setPlaying(true);
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <main
      className={s.room}
      data-theme={theme}
      data-simple={simple}
      style={
        {
          "--scene": 'url("' + withBasePath(film.still) + '")',
          "--noise":
            'url("' +
            withBasePath("/VHS/program/analog-no-signal-frame.webp") +
            '")',
          "--grain":
            'url("' + withBasePath("/ticket-demo/paper-grain.png") + '")',
        } as CSSProperties
      }
    >
      <Head>
        <title>Videokveld · Filmklubben</title>
        <meta name="robots" content="noindex" />
      </Head>
      <section className={s.stage} aria-label="Filmklubben">
        <header className={program.sectionLabel}>
          <span>{preview?.date ? "Tidligere vist" : "Neste filmklubb"}</span>
          <span>
            {preview?.date
              ? displayDate(preview.date)
              : (date ?? "Dato ikke annonsert")}
          </span>
        </header>
        <div className={s.set}>
          <div className={s.fallbackLight} />
          <div ref={tvRef} className={program.nextTv + " " + s.tv}>
            {live?.leaderId === null && !preview ? (
              <StaticFilmTv />
            ) : simple ? (
              <div className={program.nextTvScreen} data-still={film.id}>
                <div className={s.still} role="img" aria-label={film.title} />
                <span className={s.tracking} aria-hidden="true" />
                <span className={s.stillTitle}>{film.title}</span>
                {preview && (
                  <button
                    className={s.picture}
                    onClick={followLeader}
                    type="button"
                    aria-label="Tilbake til filmene"
                  />
                )}
              </div>
            ) : (
              <VideoNightTv
                key={film.id + "-" + playing + "-" + !!preview}
                film={film}
                playing={playing}
                toggle={play}
                onFailure={onFailure}
                preview={!!preview}
              />
            )}
          </div>
        </div>
        <div className={s.caption + " " + program.sectionLabel}>
          <span>{live ? "Filmer til neste kveld" : "Eksempelfilmer"}</span>
          {!live && <span>Ingen avstemning</span>}
        </div>
        <div className={s.table}>
          <ul
            key={theme}
            ref={shelf}
            className={s.cases}
            aria-label={live ? "Avstemning" : "Eksempelfilmer"}
          >
            {ranked.map(({ movie, stock }) => {
              const drag = bind(movie.id);
              const voted = selected.has(movie.id);
              return (
                <li key={movie.id} data-film-id={movie.id} className={s.place}>
                  <button
                    type="button"
                    className={s.case + " " + materials.stock}
                    data-stock={stock}
                    {...(simple ? {} : drag)}
                    aria-keyshortcuts="Shift+Enter"
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && event.shiftKey) {
                        event.preventDefault();
                        if (!event.repeat) previewFilm(movie.id);
                      }
                    }}
                    aria-label={
                      (live
                        ? voted
                          ? "Fjern stemmen fra "
                          : "Stem på "
                        : voted
                          ? "Fjern valg av "
                          : "Velg ") + movie.title
                    }
                    aria-pressed={voted}
                    onPointerMove={(event) => {
                      if (simple) return;
                      drag.onPointerMove(event);
                      if (event.pointerType !== "mouse" || event.buttons)
                        return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      const x = (event.clientX - rect.left) / rect.width;
                      const y = (event.clientY - rect.top) / rect.height;
                      event.currentTarget.style.setProperty(
                        "--pitch",
                        (y - 0.5) * 12 + "deg",
                      );
                      event.currentTarget.style.setProperty(
                        "--shine",
                        (1 - x) * 100 + "%",
                      );
                      event.currentTarget.style.setProperty(
                        "--yaw",
                        (x - 0.5) * 18 + "deg",
                      );
                    }}
                    onClick={() => {
                      if (simple && !live) previewFilm(movie.id);
                      else followLeader();
                      toggle(movie.id);
                    }}
                  >
                    <span className={s.box} aria-hidden="true">
                      <VhsCaseArtwork
                        coverImage={movie.coverImage}
                        title={movie.title}
                        eager
                      />
                      <span className={s.spine}>
                        <b>VHS</b>
                        <span
                          style={
                            {
                              "--letters": movie.title.length,
                            } as CSSProperties
                          }
                        >
                          {movie.title}
                        </span>
                        <small>{movie.year}</small>
                      </span>
                      <span className={s.top} />
                      <span className={s.edge} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <section className={s.archive} aria-labelledby="archive-title">
          <h2 id="archive-title" className={program.sectionLabel}>
            {clubSlug ? "Tidligere visninger" : "Tidligere visninger · demo"}
          </h2>
          <ul>
            {archive.failed && clubSlug && (
              <li>
                <a href={withBasePath("/" + clubSlug + "/historikk")}>
                  Se historikk
                </a>
              </li>
            )}
            {history.map((screening, index) => {
              const { film: past, date, ranking, stats } = screening;
              const label = past.title + ", " + displayDate(date);
              const expanded = openDate === date;
              const resultsId = "results-" + date;
              return (
                <li
                  key={date}
                  className={s.screening}
                  data-expanded={expanded}
                  ref={expanded ? openScreening : null}
                  onKeyDown={(event) => {
                    if (
                      event.key !== "Escape" ||
                      !expanded ||
                      preview ||
                      printing
                    )
                      return;
                    event.currentTarget
                      .querySelector<HTMLButtonElement>("[aria-expanded]")
                      ?.focus();
                    setOpenDate(null);
                  }}
                >
                  <div className={s.resultsHeader} hidden={!expanded}>
                    <FilmRoundStats stats={stats} compact />
                    <Key
                      icon={preview?.date === date ? "stop" : "play"}
                      label={
                        (preview?.date === date
                          ? simple
                            ? "Lukk stillbilde for "
                            : "Stopp trailer for "
                          : simple
                            ? "Vis stillbilde for "
                            : "Se trailer for ") + label
                      }
                      onClick={(event) => {
                        archiveTrigger.current =
                          event.detail === 0 ? event.currentTarget : null;
                        replay(screening);
                      }}
                    />
                  </div>
                  <div id={resultsId}>
                    <FilmRoundRanking
                      ranking={expanded ? ranking : ranking.slice(0, 1)}
                      intro={expanded}
                      renderFilm={({ film: entry }) => {
                        const winner = entry.id === past.id;
                        return (
                          <span
                            className={s.archiveCase + " " + materials.stock}
                            data-stock={
                              winner ? [3, 4, 2][index % 3] : entry.id % 6
                            }
                            style={
                              {
                                "--lid": `url("${withBasePath(entry.coverImage)}")`,
                              } as CSSProperties
                            }
                          >
                            {winner && screening.blood && <BloodDrips />}
                            <span className={s.archiveArt} aria-hidden={winner}>
                              <FilmResultSpine
                                film={entry}
                                hideEdition={winner}
                              />
                            </span>
                            {winner && (
                              <>
                                <button
                                  type="button"
                                  className={s.resultsToggle}
                                  aria-label={
                                    (expanded
                                      ? "Skjul resultater for "
                                      : "Vis resultater for ") + label
                                  }
                                  aria-expanded={expanded}
                                  aria-controls={resultsId}
                                  onClick={() => {
                                    setOpenDate(expanded ? null : date);
                                  }}
                                />
                                <button
                                  type="button"
                                  disabled={screening.ticket === null}
                                  className={s.screeningDate}
                                  aria-label={"Vis billett for " + label}
                                  title={"Vis billett for " + label}
                                  aria-haspopup="dialog"
                                  onClick={() => {
                                    setPrinting(screening);
                                  }}
                                >
                                  <span aria-hidden="true">
                                    <b>VHS</b>
                                    <svg viewBox="0 0 24 24">
                                      <path
                                        fillRule="evenodd"
                                        fill="currentColor"
                                        d={symbols.ticket}
                                      />
                                    </svg>
                                  </span>
                                  <time dateTime={date}>
                                    {displayDate(date)}
                                  </time>
                                </button>
                              </>
                            )}
                          </span>
                        );
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <span className={s.assist} role="status">
          {preview?.date
            ? "Tidligere vist"
            : preview
              ? "Forhåndsvisning"
              : live
                ? "Leder"
                : "Eksempel"}{" "}
          – {film.title}
        </span>
      </section>
      {printing && <Ticket {...printing} close={() => setPrinting(null)} />}
    </main>
  );
}
