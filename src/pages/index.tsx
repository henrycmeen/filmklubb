import VideoNight from "@/components/VideoNight";
import { ProgrammeShell } from "@/components/ProgrammeShell";
import { useRouter } from "next/router";
export default function DemoHome() {
  const router = useRouter();
  return (
    <ProgrammeShell
      reserve={!router.isReady || router.query.visning === "reserve"}
    >
      <VideoNight />
    </ProgrammeShell>
  );
}
