import { Directory, File, Paths } from "expo-file-system";
import { Platform, Share } from "react-native";

/**
 * Hands the export to the person. iPhone: the share sheet (Save to Files, Mail,
 * ...), then the temporary copy is removed. Android: they pick a folder and the
 * file is written there. Resolves false when they back out.
 */
export async function saveExport(filename: string, json: string): Promise<boolean> {
  if (Platform.OS === "android") {
    let folder: Directory;
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch {
      return false;
    }
    folder.createFile(filename, "application/json").write(json);
    return true;
  }
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  try {
    file.write(json);
    const result = await Share.share({ url: file.uri });
    return result.action !== Share.dismissedAction;
  } finally {
    if (file.exists) file.delete();
  }
}
