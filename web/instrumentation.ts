import type { Instrumentation } from "next";

import { reportServerError, startServerErrors } from "./lib/errors/server";

export async function register() {
  await startServerErrors();
}

// routePath is the route's file ("/r/[token]"), never the address that was asked for.
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  await reportServerError(error, { where: "next", route: context.routePath, route_type: context.routeType });
};
