package me.oneledger.emoji

import android.graphics.Paint
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OneLedgerEmojiModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OneLedgerEmoji")

    // True when this phone's fonts draw the whole emoji as one picture. A font may know an
    // emoji only without its variation selector, which looks the same, so both are tried.
    Function("canDraw") { emoji: String ->
      val paint = Paint()
      paint.hasGlyph(emoji) || paint.hasGlyph(emoji.replace("\uFE0F", ""))
    }
  }
}
