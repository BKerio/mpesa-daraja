/// <reference types="vite/client" />

// Variables read from client/.env (see .env.example)
interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
}
