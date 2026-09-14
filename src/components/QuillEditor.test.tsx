import React, { useState } from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import QuillEditor from "./QuillEditor";

jest.mock("react-quill/dist/quill.snow.css", () => ({}));
jest.mock("./media/MediaManagerModal", () => () => null);
jest.mock("../lib/supabase", () => ({
  supabase: { auth: { getSession: jest.fn().mockResolvedValue({
    data: { session: { access_token: "test-token" } },
  }) } },
}));

beforeAll(() => {
  document.execCommand = jest.fn();
  Range.prototype.getBoundingClientRect = jest.fn(() => new DOMRect(0, 0, 0, 0));
  Range.prototype.getClientRects = jest.fn(() => [] as unknown as DOMRectList);
});

afterEach(() => jest.restoreAllMocks());

it("keeps the editing area and toolbar mounted across HTML and external value updates", async () => {
  const onChange = jest.fn();
  const { container, rerender } = render(<QuillEditor value="" onChange={onChange} />);
  const editor = container.querySelector(".ql-editor");
  const toolbar = container.querySelector(".ql-toolbar");
  const html = '<h2>Walking to help others</h2><p><strong>Every mile counts</strong> <a href="https://example.com/donate">Donate</a></p><p><img src="data:image/png;base64,aGVsbG8=" alt="Donation QR code"></p>';

  for (const value of ["<p>First edit</p>", html, html + "<p>More details</p>"]) {
    rerender(<QuillEditor value={value} onChange={onChange} />);
    await waitFor(() => expect(container.querySelector(".ql-editor")).toHaveTextContent(value.includes("First") ? "First edit" : "Every mile counts"));
    expect(container.querySelector(".ql-editor")).toBe(editor);
    expect(container.querySelector(".ql-toolbar")).toBe(toolbar);
  }
  expect(editor?.querySelector("h2")).toHaveTextContent("Walking to help others");
  expect(editor?.querySelector("a")).toHaveAttribute("href", "https://example.com/donate");
  expect(editor?.querySelector("img")).toHaveAttribute("alt", "Donation QR code");
});

it("preserves the editing area when user input updates the controlled value", async () => {
  function Article() {
    const [value, setValue] = useState("");
    return <QuillEditor value={value} onChange={setValue} />;
  }
  const { container } = render(<Article />);
  const editor = container.querySelector(".ql-editor") as HTMLElement;
  for (const text of ["Jem", "Jem and Paul", "Jem and Paul walk Hadrian’s Wall"]) {
    await act(async () => {
      editor.innerHTML = `<p>${text}</p>`;
      fireEvent.input(editor);
    });
    expect(container.querySelector(".ql-editor")).toBe(editor);
    expect(editor).toHaveTextContent(text);
    expect(container.querySelector(".ql-toolbar")).toBeInTheDocument();
  }
});

it("uses the latest article and callback for bulk alt text after an edit", async () => {
  const originalChange = jest.fn();
  const latestChange = jest.fn();
  jest.spyOn(window, "alert").mockImplementation(() => {});
  const fetchMock = jest.fn().mockResolvedValue({ok: true, json: async () => ({alt: "Wall landscape"})});
  const previousFetch = global.fetch;
  global.fetch = fetchMock;
  try {
    const { container, rerender } = render(<QuillEditor value="<p>Original</p>" onChange={originalChange} />);
    const latestHtml = '<p>Updated article</p><p><img src="https://example.com/wall.jpg"></p>';
    rerender(<QuillEditor value={latestHtml} onChange={latestChange} />);
    latestChange.mockClear();
    originalChange.mockClear();
    fireEvent.click(container.querySelector(".ql-bulkAlt")!);
    await waitFor(() => expect(latestChange).toHaveBeenCalledWith(expect.stringContaining('alt="Wall landscape"')));
    expect(latestChange).toHaveBeenLastCalledWith(expect.stringContaining("Updated article"));
    expect(originalChange).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith("/.netlify/functions/generate-alt-text", expect.objectContaining({body: JSON.stringify({image_url: "https://example.com/wall.jpg"})}));
  } finally {
    global.fetch = previousFetch;
  }
});
