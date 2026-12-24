import { z } from "zod";

export const mcpClientInput = z.object({ clientId: z.string().max(200) });
