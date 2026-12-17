import type { GetServerSideProps } from "next";
import { ClubProgramHome } from "@/components/ClubProgramHome";
import { ProgrammeShell, type Programme } from "@/components/ProgrammeShell";
import { resolveClubSlugParam } from "@/lib/clubSlug";
import {
  getPublicFilmHistory,
  getPublicFilmRound,
} from "@/lib/filmScheduleService";
import { combinedFilmCatalogue } from "@/lib/filmCatalogue";
import { exampleFilms } from "@/lib/useVideoNight";
import { getCanonicalClubId } from "@/lib/filmClubProgramme";

type Props = { clubSlug: string; programme: Programme; reserve: boolean };
export const getServerSideProps: GetServerSideProps<Props> = async ({
  params,
  query,
  res,
}) => {
  res.setHeader("Cache-Control", "private, no-store");
  const clubSlug = resolveClubSlugParam(params?.clubSlug);
  if (!/^[a-z0-9-]{1,64}$/.test(clubSlug)) return { notFound: true };
  const programme: Programme = { date: null, films: [], history: [] };
  try {
    const round = getPublicFilmRound(
      clubSlug,
      typeof query.screening === "string" &&
        /^[a-z0-9-]{1,128}$/.test(query.screening)
        ? query.screening
        : undefined,
    );
    if (round) {
      const date =
        round.status === "closed"
          ? round.snapshot.scheduledAt
          : "scheduledAt" in round
            ? round.scheduledAt
            : null;
      if (date)
        programme.date = new Date(date).toLocaleString("nb-NO", {
          dateStyle: "long",
          timeStyle: "short",
          timeZone: "Europe/Oslo",
        });
      const winner =
        round.status === "closed" ? round.snapshot.ranking[0]?.film : null;
      const ids = "candidateIds" in round ? round.candidateIds : [];
      programme.examples =
        round.status === "idle" &&
        !ids?.length &&
        getCanonicalClubId(clubSlug) === "na";
      programme.winner = !!winner;
      const films = winner
        ? [winner]
        : programme.examples
          ? exampleFilms
          : combinedFilmCatalogue.filter((f) => ids?.includes(f.id));
      programme.films = films.map(({ title, year, coverImage }) => ({
        title,
        year,
        coverImage,
      }));
    } else programme.error = true;
    programme.history = getPublicFilmHistory(clubSlug).flatMap(
      ({ snapshot }) => {
        const title = snapshot.ranking[0]?.film.title;
        return title
          ? [
              {
                title,
                date: new Date(snapshot.scheduledAt).toLocaleDateString(
                  "sv-SE",
                  { timeZone: "Europe/Oslo" },
                ),
              },
            ]
          : [];
      },
    );
  } catch {
    programme.error = true;
  }
  return {
    props: { programme, clubSlug, reserve: query.visning === "reserve" },
  };
};
export default function ClubHomePage({ programme, clubSlug, reserve }: Props) {
  return (
    <ProgrammeShell key={clubSlug} programme={programme} reserve={reserve}>
      <ClubProgramHome clubSlug={clubSlug} />
    </ProgrammeShell>
  );
}
