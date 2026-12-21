import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig(() => {
  const repository =
    process.env.GITHUB_REPOSITORY?.split("/").pop() || "Controle-Patrimonial";
  const base =
    process.env.GITHUB_ACTIONS === "true"
      ? repository.endsWith(".github.io")
        ? "/"
        : "/" + repository + "/"
      : "/";
  return {
    plugins: [react()],
    base,
    resolve: {
      alias: {
        "@inventory-seed": fileURLToPath(
          new URL("./src/data/demo_public.json", import.meta.url),
        ),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom"],
            supabase: ["@supabase/supabase-js"],
          },
        },
      },
    },
  };
});
