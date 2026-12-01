import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TagsField from "./TagsField";

// بلا مزود لغة يعيد t المفتاح نفسه، فنبحث عن الأزرار بمفاتيحها
const Harness = ({ initial = [], max }: { initial?: string[]; max?: number }) => {
  const [values, setValues] = useState(initial);
  return <TagsField label="tags" values={values} onChange={setValues} max={max} />;
};

const input = () => screen.getByLabelText("tags") as HTMLInputElement;

describe("TagsField", () => {
  it("splits on the Arabic comma as well as the Latin one", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "تسويق رقمي، ريادة أعمال, تصميم" } });
    expect(screen.getByText("تسويق رقمي")).toBeInTheDocument();
    expect(screen.getByText("ريادة أعمال")).toBeInTheDocument();
    // ما بعد آخر فاصلة ما زال يُكتب
    expect(input().value).toBe("تصميم");
  });

  it("adds the draft with the visible button and with Enter", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "تمويل" } });
    fireEvent.click(screen.getByRole("button", { name: "common.add" }));
    expect(screen.getByText("تمويل")).toBeInTheDocument();
    expect(input().value).toBe("");

    fireEvent.change(input(), { target: { value: "شراكات" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(screen.getByText("شراكات")).toBeInTheDocument();
  });

  it("ignores duplicates and stops at the limit", () => {
    render(<Harness initial={["a"]} max={2} />);
    fireEvent.change(input(), { target: { value: "a, b, c," } });
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["a", "b"]);
    expect(input()).toBeDisabled();
  });

  it("removes a tag with its labelled control", () => {
    render(<Harness initial={["a", "b"]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "pgProfile.tags.remove" })[0]);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["b"]);
  });
});
