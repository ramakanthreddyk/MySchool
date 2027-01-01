import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "myschool-api";
export default defineRailway(() => {
  const myschoolApi = service("myschool-api", {
    source: github("ramakanthreddyk/MySchool"),
    build: { buildEnvironment: "V3", builder: "RAILPACK" },
    start: "node backend/start.mjs",
    healthcheck: "/health/ready",
    healthcheckTimeout: 300,
    replicas: { "asia-southeast1-eqsg3a": 1 },
  });

  return project("MySchool-staging", {
    variables: { managed: false },
    resources: [myschoolApi],
  });
});
