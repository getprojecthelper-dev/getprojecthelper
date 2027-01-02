import { describe, test } from "vitest";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { getPlan, planForPriceId, PLANS } from "./plans";

describe("plans", () => {
  test("Pricing and the database allow the same number of projects", () => {
    const dir = "drizzle/migrations/";
    const limits = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()
      .flatMap((name) => readFileSync(dir + name, "utf8").match(/FUNCTION public\.plan_project_limit\(_plan text\)[\s\S]*?\$\$;/g) ?? []).at(-1)!;
    for (const plan of PLANS) {
      const limit = limits.match(new RegExp(`WHEN '${plan.id}' THEN (\\d+)`))?.[1] ?? limits.match(/ELSE (\d+)/)?.[1];
      assert.equal(Number(limit), plan.projectLimit);
      assert.equal(plan.features.filter((line) => /active project/.test(line)).join(), `${limit} active project${limit === "1" ? "" : "s"}`);
    }
  });
  test("free gives 100 credits and 1 project", () => {
    assert.equal(getPlan("free").credits, 100);
    assert.equal(getPlan("free").projectLimit, 1);
  });
  test("legacy starter keeps 1,000 credits and 2 projects", () => {
    const p = planForPriceId("starter_monthly")!;
    assert.deepEqual([p.inrPrice, p.credits, p.projectLimit], [199, 1000, 2]);
  });
  test("starter bills $1.00 USD, the smallest amount Razorpay accepts", () => {
    const p = planForPriceId("starter_monthly")!;
    assert.equal(p.currency, "USD");
    assert.equal(p.usdPrice, 1);
    assert.equal(Math.round(p.usdPrice! * 100), 100);
  });
  test("student has 1,000 credits and 3 projects", () => {
    const p = planForPriceId("student_monthly")!;
    assert.deepEqual([p.inrPrice, p.credits, p.projectLimit], [399, 1000, 3]);
  });
  test("Max has 3,000 credits and 15 projects", () => {
    const p = planForPriceId("professional_monthly")!;
    assert.equal(p.name, "Max");
    assert.deepEqual([p.inrPrice, p.credits, p.projectLimit], [999, 3000, 15]);
  });
});
