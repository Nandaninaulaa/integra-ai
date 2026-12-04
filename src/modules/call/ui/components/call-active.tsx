"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { CallControls, SpeakerLayout } from "@stream-io/video-react-sdk";

interface Props {
  onLeave: () => Promise<void>;
  meetingName: string;
}

export const CallActive = ({ onLeave, meetingName }: Props) => {
  const router = useRouter();

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  const handleNavigation = async () => {
    if (!window.confirm("Are you sure you want to leave this meeting?")) {
      return;
    }

    try {
      await onLeave();
      router.push("/");
    } catch (error) {
      console.error("Failed to leave meeting:", error);
    }
  };

  return (
    <div className="flex flex-col justify-between p-4 h-full text-white">
      <div className="bg-[#101213] rounded-full p-4 flex items-center gap-4 min-w-0">
        <button
          type="button"
          onClick={handleNavigation}
          aria-label="Leave meeting and return home"
          className="flex items-center justify-center p-1 bg-white/10 rounded-full w-fit shrink-0"
        >
          <Image src="/logo.svg" width={22} height={22} alt="Logo" />
        </button>
        <h4
          title={meetingName}
          className="min-w-0 flex-1 truncate max-w-[200px] sm:max-w-md text-base"
        >
          {meetingName}
        </h4>
      </div>
      <SpeakerLayout />
      <div className="bg-[#101213] rounded-full px-4">
        <CallControls onLeave={onLeave} />
      </div>
    </div>
  );
};
