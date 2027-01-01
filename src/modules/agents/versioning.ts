export function shouldCreateAgentVersion(
  previous: { name: string; instructions: string; voice: string },
  next: { name: string; instructions: string; voice: string }
) {
  return (
    previous.name !== next.name ||
    previous.instructions !== next.instructions ||
    previous.voice !== next.voice
  );
}

export function getNextAgentVersionNumber(latestVersion: number | undefined) {
  return (latestVersion ?? 0) + 1;
}

export function restoreAgentPromptVersion(
  snapshot: { name: string; instructions: string; voice: string }
) {
  return {
    name: snapshot.name,
    instructions: snapshot.instructions,
    voice: snapshot.voice,
  };
}
