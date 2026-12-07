/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular module dependencies are forbidden across src/.",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "engine-must-be-pure",
      severity: "error",
      comment: "Deterministic verification engine must stay pure and framework-agnostic.",
      from: {
        path: "^src/engine/",
      },
      to: {
        path: "^src/(?:components|app)/|node_modules/(?:react|react-dom|next|@google/genai)(?:/|$)",
      },
    },
    {
      name: "client-no-server",
      severity: "error",
      comment:
        "Client components and hooks cannot import server services, API routes, or @google/genai.",
      from: {
        path: "^src/(?:components|hooks)/",
      },
      to: {
        path: "^src/(?:services|app/api)/|node_modules/@google/genai(?:/|$)",
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
