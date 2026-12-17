import { Component, useSyncExternalStore, type ReactNode } from "react";
import Head from "next/head";
import { withBasePath } from "@/lib/basePath";
import { exampleFilms, exampleHistory } from "@/lib/useVideoNight";
import s from "@/styles/reserve.module.css";

type Poster = { title: string; year: number; coverImage: string };
export type Programme = {
  date: string | null;
  films: Poster[];
  history: { date: string; title: string }[];
  error?: boolean;
  examples?: boolean;
  winner?: boolean;
};
const subscribe = () => () => undefined;
const demo: Programme = {
  date: null,
  examples: true,
  films: [...exampleFilms],
  history: exampleHistory.map(({ date, film }) => ({
    date,
    title: film.title,
  })),
};
function Reserve({ programme }: { programme?: Programme }) {
  const data = programme ?? demo;
  return (
    <main className={s.sheet}>
      <Head>
        <title>Filmklubben · Program</title>
      </Head>
      <header>
        <strong>FILMKLUBBEN</strong>
        <span>{programme ? "PROGRAM" : "DEMO"}</span>
      </header>
      <h1>Neste filmklubb</h1>
      <p>
        {data.error
          ? "Programmet kunne ikke hentes."
          : (data.date ?? "Dato ikke annonsert")}
      </p>
      <div className={s.note}>
        Forenklet program · Kun lesing{" "}
        <a href="?visning=vanlig">Prøv full visning</a>
      </div>
      {data.films.length > 0 && (
        <>
          <h2>
            {data.examples
              ? "Eksempelfilmer"
              : data.winner
                ? "Vi viser"
                : "Filmene"}
          </h2>
          <ul>
            {data.films.map((f) => (
              <li key={f.coverImage}>
                <img src={withBasePath(f.coverImage)} alt="" loading="lazy" />
                <strong>{f.title}</strong> <small>{f.year}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.history.length > 0 && (
        <>
          <h2>Tidligere visninger</h2>
          {data.history.map((item) => (
            <div className={s.row} key={item.date + item.title}>
              <strong>{item.title}</strong>
              <time>{item.date.split("-").reverse().join(".")}</time>
            </div>
          ))}
        </>
      )}
    </main>
  );
}
class Boundary extends Component<{
  children: ReactNode;
  programme?: Programme;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Reserve programme={this.props.programme} />
    ) : (
      this.props.children
    );
  }
}
export function ProgrammeShell({
  children,
  programme,
  reserve,
}: {
  children: ReactNode;
  programme?: Programme;
  reserve: boolean;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!hydrated || reserve) return <Reserve programme={programme} />;
  return <Boundary programme={programme}>{children}</Boundary>;
}
