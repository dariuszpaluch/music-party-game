/** @throws Error with the HTTP status as its message, when the server refused the request. */
export const readJson = async <Body>(res: Response): Promise<Body> => {
  if (!res.ok) {
    throw new Error(String(res.status));
  }

  return (await res.json()) as Body;
};
