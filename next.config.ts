import "./src/env";

import { withWorkflow } from "workflow/next";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    typedRoutes: true,
    experimental: {
        serverSourceMaps: true,
    },
};

export default withWorkflow(nextConfig);
