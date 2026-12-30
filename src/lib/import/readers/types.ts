/** A document reader normalizes any input into these "sheets", which then flow
 *  through the same classify / extract / dedup pipeline as a spreadsheet. */
export interface SheetInput {
  name: string;
  data: unknown[][];
}
