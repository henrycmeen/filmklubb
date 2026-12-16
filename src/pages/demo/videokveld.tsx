import VideoNight from "@/components/VideoNight";
// An opt-in local installation. No club slug, vote API or member data.
export function getServerSideProps() {
  return process.env.FILMKLUBB_VIDEO_DEMO === "1"
    ? { props: {} }
    : { notFound: true };
}

export default function Demo() {
  return <VideoNight />;
}
