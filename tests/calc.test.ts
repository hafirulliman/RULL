import { describe, expect, it } from "vitest";
import { evaluate, isExpression } from "../src/lib/calc";

describe("amount calculator", () => {
  it("adds and subtracts exactly", () => {
    expect(evaluate("45+12.50+8.90")).toBe("66.40");
    expect(evaluate("0.1+0.2")).toBe("0.30");
    expect(evaluate("100-13.90")).toBe("86.10");
  });
  it("multiplies and divides before adding", () => {
    expect(evaluate("2+3×4")).toBe("14.00");
    expect(evaluate("120÷3")).toBe("40.00");
    expect(evaluate("10/3")).toBe("3.33");
    expect(evaluate("20/3")).toBe("6.67");
  });
  it("accepts typed symbols and thousands commas", () => {
    expect(evaluate("1,200 * 2")).toBe("2400.00");
    expect(evaluate("50x2")).toBe("100.00");
  });
  it("gives negative or zero results so the form can refuse them", () => {
    expect(evaluate("10-20")).toBe("-10.00");
    expect(evaluate("5-5")).toBe("0.00");
  });
  it("refuses what it cannot work out", () => {
    expect(evaluate("5/0")).toBeNull();
    expect(evaluate("5+")).toBeNull();
    expect(evaluate("5++2")).toBeNull();
    expect(evaluate("")).toBeNull();
  });
  it("tells a sum from a plain amount", () => {
    expect(isExpression("12.50")).toBe(false);
    expect(isExpression("-12.50")).toBe(false);
    expect(isExpression("12+3")).toBe(true);
    expect(isExpression("12×3")).toBe(true);
  });
});
