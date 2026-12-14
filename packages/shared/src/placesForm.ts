/**
 * A place needs a position before it can be saved. An empty field would become 0, and 0, 0 is a
 * valid point in the Gulf of Guinea, so the server would accept it. The screen asks first.
 */
export const hasPosition = (lat: string, lng: string): boolean =>
  lat.trim() !== '' && lng.trim() !== '';
