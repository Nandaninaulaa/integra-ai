CREATE TABLE "agent_prompt_versions" (
  "id" text PRIMARY KEY,
  "agent_id" text NOT NULL,
  "user_id" text NOT NULL,
  "version_number" integer NOT NULL,
  "name" text NOT NULL,
  "instructions" text NOT NULL,
  "voice" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

ALTER TABLE "agent_prompt_versions"
  ADD CONSTRAINT "agent_prompt_versions_agent_id_agents_id_fk"
  FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE;

ALTER TABLE "agent_prompt_versions"
  ADD CONSTRAINT "agent_prompt_versions_user_id_user_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;

CREATE UNIQUE INDEX "agent_prompt_versions_agent_version_idx"
  ON "agent_prompt_versions" ("agent_id", "version_number");
