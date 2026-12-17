// Lets plain Node load web/lib the way Next does: extensionless imports, "@/",
// and empty stand-ins for the few framework modules these read models touch.
import { readFile } from "node:fs/promises";
import ts from "typescript";

const STUBS = {
  "server-only": "",
  "react": "export const cache = (fn) => fn;",
  "next/headers": "export const cookies = async () => ({ get: () => undefined, getAll: () => [], set: () => {} }); export const headers = async () => new Headers();",
  "next/cache": "export const revalidatePath = () => {}; export const revalidateTag = () => {};",
};
const web = new URL("../../", import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier in STUBS) {
    return { url: `data:text/javascript,${encodeURIComponent(STUBS[specifier])}`, shortCircuit: true };
  }
  const local = specifier.startsWith("@/") ? new URL(specifier.slice(2), web).href : specifier;
  try {
    return await next(local, context);
  } catch (error) {
    for (const suffix of [".ts", "/index.ts", ".js"]) {
      try { return await next(local + suffix, context); } catch { /* try the next one */ }
    }
    throw error;
  }
}

// Next compiles each file on its own and drops imports that are only types.
// Node's own type stripping does not, so use the project's TypeScript.
export async function load(url, context, next) {
  if (!url.startsWith("file:") || !/\.tsx?$/.test(url)) return next(url, context);
  const source = await readFile(new URL(url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
