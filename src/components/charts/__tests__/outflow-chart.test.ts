import { expect, it } from "vitest";
import { axisLabel } from "../outflow-chart";

it("labels the axis without changing the numbers", () => {
  expect([0, 750, 1500, 2250, 3000, 12_000].map(axisLabel)).toEqual(["0", "750", "1.5K", "2.25K", "3K", "12K"]);
});
