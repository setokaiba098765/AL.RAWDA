import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@prisma/client", "prisma", "playwright", "exceljs"],
};

export default config;
