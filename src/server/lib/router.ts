import { createRouter as createApiRouter } from "@bottomstearablesesameremover/api-kit";

/** A router of this app: invalid input is answered with a 400 in api-kit's `{ error, issues }` shape. */
export const createRouter = () => createApiRouter();
