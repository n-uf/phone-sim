// The second try for a part of the script that doesn't come (src/stage/again.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { again } from "../src/stage/again.ts";

test("a part that doesn't load is asked for once more", async () => {
  const fails = async () => { throw new TypeError("Failed to fetch dynamically imported module: data:text/javascript,export const part = 'a stranger'; //x.js"); };
  const whole = ({ part }) => part !== undefined;
  // What the second try asks for is the address it was given, whatever the error names.
  const soon = [5, 300];
  assert.equal((await again(fails, "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  assert.equal((await again(async () => ({ part: "at once" }), "data:text/javascript,throw 1 //", whole, soon)).part, "at once");
  // An answer that isn't the part counts as none, both times.
  assert.equal((await again(async () => ({}), "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  await assert.rejects(again(fails, "data:text/javascript,export const other = 1; //", whole, soon));
  // One that never answers counts as none too, both times.
  const never = () => new Promise(() => {});
  assert.equal((await again(never, "data:text/javascript,export const part = 'there'; //", whole, soon)).part, "there");
  await assert.rejects(again(never, "data:text/javascript,await new Promise((ready) => setTimeout(ready, 1000)); //", whole, soon), /doesn't answer/);
});
