import { preparePosterPhoto } from "../poster-photo";

const mockDeleted: string[] = [];
const mockSave = jest.fn();
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation((path: string) => ({ delete: () => mockDeleted.push(path) })),
}));
jest.mock("expo-image-manipulator", () => {
  const context = { crop: () => context, resize: () => context, renderAsync: async () => ({ width: 3000, height: 4000, saveAsync: (o: unknown) => mockSave(o) }) };
  return { ImageManipulator: { manipulate: () => context }, SaveFormat: { JPEG: "jpeg" } };
});

const view = { width: 360, height: 320 };
beforeEach(() => { mockDeleted.length = 0; mockSave.mockReset(); });

it("leaves only the file the recognizer will delete", async () => {
  mockSave.mockResolvedValueOnce({ uri: "file:///read.jpg" }).mockResolvedValueOnce({ uri: "file:///small.jpg", base64: "AA", width: 1200, height: 1067 });
  expect(await preparePosterPhoto("file:///original.jpg", view))
    .toEqual({ readUri: "file:///read.jpg", photo: { uri: "data:image/jpeg;base64,AA", width: 1200, height: 1067 } });
  expect(mockDeleted).toEqual(["file:///small.jpg", "file:///original.jpg"]);
});

it("falls back to the original, and drops its own copy, when preparing fails", async () => {
  mockSave.mockResolvedValueOnce({ uri: "file:///read.jpg" }).mockRejectedValueOnce(new Error("memory"));
  expect(await preparePosterPhoto("file:///original.jpg", view)).toEqual({ readUri: "file:///original.jpg", photo: null });
  expect(mockDeleted).toEqual(["file:///read.jpg"]);
});
