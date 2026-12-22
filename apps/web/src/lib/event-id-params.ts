/**
 * Typed at the route, not coerced in the component: a URL carrying anything but a positive
 * integer never reaches the query, so it cannot spend three retries on a 400.
 */
export const eventIdParams = {
  parse: ({ id }: { id: string }) => {
    const parsed = Number(id);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error(`Invalid event id: ${id}`);
    }
    return { id: parsed };
  },
  stringify: ({ id }: { id: number }) => ({ id: String(id) }),
};
