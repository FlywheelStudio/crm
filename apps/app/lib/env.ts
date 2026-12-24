/**
 * Where the server reaches the API. The public address works too, but when both
 * run on one machine it would send every request out to the internet and back.
 */
export const API_URL =
	process.env.API_INTERNAL_URL ??
	process.env.NEXT_PUBLIC_API_URL ??
	"http://localhost:3001";
