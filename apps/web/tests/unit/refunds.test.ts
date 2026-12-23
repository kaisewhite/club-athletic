import { expect, it } from "vitest";
import { shuttleRefund } from "../../app/lib/refunds";

it("uses the seven original guests and Natalie's fare for everyone else", () => {
  const original = ["Amelia Drake", "Augustus Shewchuck", "Kristy Khoury", "Olajuwon Jones",
    "Pete F.", "Ted Delcima", "Valeriia Stobolva"];
  for (const name of original) {
    expect(shuttleRefund(name)).toEqual({ euros: 17800, paid: 20184, refund: 9184 });
  }
  for (const name of ["Natalie Northup", "Christie Navarre", "Natalie Moine"]) {
    expect(shuttleRefund(name)).toEqual({ euros: 10855, paid: 12121, refund: 1121 });
  }
});
