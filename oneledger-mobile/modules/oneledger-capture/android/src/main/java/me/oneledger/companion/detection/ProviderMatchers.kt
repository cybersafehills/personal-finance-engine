package me.oneledger.companion.detection

/**
 * On-device provider detection — a direct port of
 * `supabase/functions/_shared/providers.ts` (ADR 0009 §3, ADR 0010 §2).
 *
 * The listener runs this against every notification BEFORE anything leaves the
 * device. A message that matches no provider is discarded: never parsed, never
 * queued, never sent, never logged. `detect` is deliberately permissive
 * ("plausibly this provider's financial SMS") — a genuine-but-unparseable
 * message still becomes preserved server-side evidence; the server's
 * provider-specific parser makes the final "parseable vs review" call.
 *
 * Keep this in lockstep with the Deno version. `ProviderMatchersTest` carries
 * the same accept/reject cases as `_shared/tests` — it is the cross-language
 * guard.
 */

data class DetectedProvider(
    /** Canonical provider identifier, e.g. `mtn_momo`. */
    val providerKey: String,
    /** The connector adapter contract key, e.g. `mtn_momo_sms_v1`. */
    val connectorKey: String,
    val channel: String = "sms",
)

private data class ProviderMatcher(
    val provider: DetectedProvider,
    val detect: (String) -> Boolean,
)

// MTN Rwanda Mobile Money SMS. Markers seen across every real fixture in
// ingest-momo/tests/fixtures.ts: an RWF amount plus at least one MTN-specific
// token or a Mobile Money transaction verb.
private val MTN_MARKERS: List<Regex> = listOf(
    Regex("y['’]ello", RegexOption.IGNORE_CASE),
    Regex("mobile\\s?money", RegexOption.IGNORE_CASE),
    Regex("\\bTxId:", RegexOption.IGNORE_CASE),
    Regex("\\bFT\\s?Id:", RegexOption.IGNORE_CASE),
    Regex("\\bET\\s?Id:", RegexOption.IGNORE_CASE),
    Regex("\\*(?:RW|EN)#\\s*$", RegexOption.IGNORE_CASE),
    Regex("\\bDial\\s+\\*\\d", RegexOption.IGNORE_CASE),
)

private val MTN_VERBS: List<Regex> = listOf(
    Regex("payment of\\s+[\\d,]+\\s+RWF", RegexOption.IGNORE_CASE),
    Regex("[\\d,]+\\s+RWF\\s+transferred to\\b", RegexOption.IGNORE_CASE),
    Regex("you have received\\s+[\\d,]+\\s+RWF", RegexOption.IGNORE_CASE),
    Regex("a transaction of\\s+[\\d,]+\\s+RWF", RegexOption.IGNORE_CASE),
    Regex("transaction with amount\\s+[\\d,]+\\s+RWF", RegexOption.IGNORE_CASE),
)

// Whose message is this? Port of `_shared/message-reader/identity.ts`; the
// reasoning is written there. A brand counts only when the message speaks AS
// that provider, never when it merely names it.
private fun rx(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE)

private const val AIRTEL = "airtel ?money|airtel rwanda|airtel"
private const val MTN = "mtn ?(?:momo|mobile ?money|rwanda)|momo by mtn|momo ?rwanda|mtn|momo"

private const val BANK_OF_KIGALI = "bank of kigali|bk ?e-?bank(?:ing)?|bk"
private val BANKS: List<String> = listOf(
    BANK_OF_KIGALI,
    "bank of africa|boa(?: bank)?",
    "equity(?: bank)?|eazzy ?app|eazzy ?banking",
    "i ?& ?m(?: bank)?|i and m bank",
    "bpr(?: bank)?",
    "kcb(?: bank)?",
    "cogebanque",
    "ecobank",
    "access ?bank",
    "gt ?bank|guaranty trust bank",
    "ncba(?: bank)?",
    "urwego(?: bank)?",
    "unguka(?: bank)?",
    "zigama(?: css)?",
    "umwalimu sacco",
    "ab bank",
    "duterimbere(?: imf)?",
)

private val MTN_FORMS: List<Regex> = listOf(
    rx("""\by['’]ello\b"""),
    rx("""\*(?:RW|EN)#\s*$"""),
    rx("""^\s*\*1\d\d\*"""),
    rx("""\b(?:FT|ET)\s?Id\s*:"""),
    rx("""\bFinancial Transaction Id\s*:"""),
    rx("""\bon your mobile money account\b"""),
)

private val NOTE_START = rx(
    """\b(?:message from (?:the )?(?:sender|receiver|recipient)|sender['’]?s? message|(?<!with )message|reason|narration|remarks?|motif|raison|impamvu|ubutumwa|note)\s*:""",
)
private val CLOSING = rx(
    """\b(?:(?:airtel ?money|momo|wallet|account)\s+)?(?:your new balance|new balance|balance|bal|nouveau solde|solde|asigaye(?:ho)?|usigaranye)\b\s*(?:available|disponible|actuel)?\s*(?:is|:|\.|-)*\s*(?:(?:RWF|FRW|RF)\s*)?\d""",
)
private val INCOMING = rx(
    """\b(?:received|credited|sent you|re[çc]u|cr[ée]dit[ée]|wakiriye|yakiriye)""",
)
private val FEE_BEFORE_CLOSING = rx(
    """\b(?:fees?|frais|charges?)\b\s*:?\s*(?:(?:RWF|FRW|RF)\s?)?\d[\d,.]*(?:\s?(?:RWF|FRW|RF)\b)?[\s.,;|]*$""",
)

/** Removes the part another person wrote. */
private fun withoutSenderNote(message: String): String {
    val start = NOTE_START.find(message) ?: return message
    val before = message.substring(0, start.range.first)
    if (CLOSING.containsMatchIn(before)) return before.trim()
    val rest = message.substring(start.range.last + 1)
    var last = CLOSING.findAll(rest).lastOrNull()?.range?.first ?: return before.trim()
    if (!INCOMING.containsMatchIn(before)) {
        FEE_BEFORE_CLOSING.find(rest.substring(0, last))?.let { last = it.range.first }
    }
    return "$before. ${rest.substring(last)}".trim()
}

private fun headedBy(message: String, brand: String): Boolean {
    val name = """(?:$brand)(?: (?:rwanda|mobile|app|plc|ltd|css|imf|sacco|international))*(?: ?\(rwanda\))?"""
    return listOf(
        """^\W*(?:from\s+)?$name\s*(?:[:.|\]>!-]|(?:debit |credit |txn |transaction |e-?)?alerte?\b|notification\b|notice\b)""",
        """^\W*(?:dear|hello|hi|cher|chere|bonjour|muraho|mukiriya)[^.:!?]{0,40}[,:]\s*$name\s*[:.!-]""",
        """\b$name\s+(?:new\s+)?(?:balance|bal|solde)\s*(?:is|:)?\s*(?:(?:RWF|FRW|RF)\s?)?\d""",
    ).any { rx(it).containsMatchIn(message) }
}

private fun speaksAs(message: String, brand: String): Boolean {
    val name = """(?:$brand)(?: (?:rwanda|mobile|plc|ltd))*"""
    val event =
        "(?:account|wallet|a/?c|card|compte|carte|balance|solde|transfer|transaction|withdrawal|payment|purchase|recharge|deposit)"
    return listOf(
        """^\W*$name\s+$event\b""",
        """^\W*dear [a-z ]{2,30}, $name\s+(?:account|a/?c)\s+[\dx*]{4,}""",
        """\b(?:your|votre|vos|yawe)\s+$name\s+(?:[a-z-]+\s+)?$event\b""",
        """\b(?:your|votre)\s+(?:account|wallet|a/?c|card|compte|carte)\s+(?:(?:number|no\.?|ending|ending in)\s*)?(?:[\dx*.-]+\s+)?(?:at|with|in|chez|a|à)\s+$name\b""",
        """\bvotre\s+compte\s+$name\b""",
        """\b(?:konti|compte)\s+(?:yawe\s+)?(?:ya|yo muri|muri|chez)\s+$name\b""",
        """\b$name\s+(?:new\s+)?(?:balance|bal|solde|transaction id|txn(?: id)?|receipt)\b""",
        """\b(?:balance|solde)\s+$name\s*:""",
        """\b(?:thank you for|merci (?:de|d'|pour)|murakoze)\s+(?:using|banking with|choosing|utiliser|choisir|gukoresha|votre confiance)?\s*$name\b""",
        """[.!|]\s*$name\s*[.!|]""",
        """(?:[.!|]|\s[-–]|:\d\d(?: ?[ap]m)?)\s*(?:regards,?\s*|by\s+)?$name\s*[.!]?\s*(?:\d[\d/.:\sTapm-]*)?$""",
    ).any { rx(it).containsMatchIn(message) }
}

private fun paidWith(message: String, brand: String): Boolean =
    !rx("""\b(?:account|a/c|acct|acc|card)\b""").containsMatchIn(message) &&
        rx("""\byou(?:'ve| have)? (?:successfully )?(?:paid|bought|purchased)\b[^.]{0,120}\b(?:via|using|with)\s+(?:$brand)\b""")
            .containsMatchIn(message)

private fun accountMovementAt(message: String, brand: String): Boolean =
    rx("""\byour (?:account|a/?c|card)\b[^.]{0,40}\b(?:has been |was |is )?(?:debited|credited)\b""")
        .containsMatchIn(message) &&
        rx("""\bat (?:$brand)\s*[.,]""").containsMatchIn(message)

/** A bank that never names itself: its reference, or your own partly hidden account that moved. */
private val BANK_REFERENCE = Regex("""\bFT(?:CM)?\d{5}[A-Z0-9]{4,}\b""")

/** Forms only Bank of Kigali writes. They name the other side too, so they decide before names are counted. */
private val BK_FORMS = listOf(
    rx("""\bfor (?:enquiry|enquiries|inquiry|inquiries),? call BK\b"""),
    rx("""\b(?:credited|debited) (?:account|a/c)\s*:.{0,200}\bEvent ?#\s*:\s*FTCM\d{5}"""),
)
private val OWN_ACCOUNT_MOVED = rx(
    """\b(?:your|votre) (?:account|a/?c|acct|compte)\b[^.\d*xX]{0,20}(?!(?:\+?250|0)?7[2389])(?:\d+-?)?(?:[*xX]{2,}|\*|\.{2,3})[ -]?\d{2,}\b[^.]{0,30}\b(?:debited|credited|d[ée]bit[ée]|cr[ée]dit[ée])""",
)

/** Any institution, in any words: what it prints that a person does not. See writtenByInstitution in identity.ts. */
private val PRINTED_REFERENCE = rx(
    """\b(?:ref(?:erence|[ée]rence)?|r[ée]f|txn|trans(?:action)?|trx|receipt|re[çc]u|tid|trace|nimero|numero)\b\.?\s*(?:id|no|num(?:ber|[ée]ro)?|ref(?:erence)?|y['’]\w+)?\s*[.:#-]*\s*(?=[A-Z0-9/-]*\d[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{5,}""",
)
private val PRINTED_BALANCE = rx(
    """\b(?:balance|bal|solde|avail(?:able)?|asigaye(?:ho)?|hasigaye(?:ho)?|usigaranye|disponible)\b\.?[^\d.;]{0,30}\d""",
)
private val INSTITUTION_DETAILS: List<Regex> = listOf(
    rx("""\b(?:charges?|chgs?|fees?|frais|commission|ikiguzi)\b[^\d.;]{0,20}[1-9]"""),
    rx("""\b\d{1,4}[-/. ](?:\d{1,2}|[a-zéû]{3,9})[-/. ]\d{2,4}\b.{0,8}?\b\d{1,2}:\d{2}"""),
    rx("""(?:\d|\b|(?<=\s))[*xX]{2,}\d{2,}|\b(?:ending|irangira|(?:se )?terminant|finissant)\s+(?:in |with |by |na |par )?\d{3,}"""),
)
private const val ENDING =
    """(?:ending|irangira|(?:se )?terminant|finissant)\s+(?:in |with |by |na |par )?\d{3,}"""
private const val HIDDEN = """(?!(?:\+?250|0)?7[2389])(?:\d+-?)?(?:[*xX]{2,}|\*|\.{2,3})[ -]?\d{2,}"""
private val OWN_NUMBER_SHOWN = rx(
    """(?<!\p{L})(?:(?:your|votre)\s+(?:[\p{L}-]+\s+){0,2}(?:account|a/?c|acct|card|compte|carte)|konti yawe|ikarita yawe)(?!\p{L})\s*(?:no\.?|number)?\s*(?:$HIDDEN|$ENDING)""",
)
private val LABELLED_NUMBER = rx(
    """(?<!\p{L})(?:account|acct?|a/c|card|compte|carte|konti)(?!\p{L})(?:\s+n[°o]?\.)?[^\d*xX.;]{0,20}(?:$HIDDEN|$ENDING)""",
)
private val MTN_WORDING = rx(
    """mobile\s?money|\bTxId:|\bdial\s+\*\d|\b(?:payment of|you have received|a transaction of|transaction with amount)\s+[\d,]+\s+RWF|[\d,]+\s+RWF\s+transferred to\b""",
)

private fun writtenByInstitution(message: String): Boolean {
    if (MTN_WORDING.containsMatchIn(message)) return false
    val balance = PRINTED_BALANCE.containsMatchIn(message)
    val others = INSTITUTION_DETAILS.count { it.containsMatchIn(message) }
    if (INCOMING.containsMatchIn(message) && !balance) return false
    if (OWN_NUMBER_SHOWN.containsMatchIn(message)) return true
    if (LABELLED_NUMBER.containsMatchIn(message) && (balance || others >= 2)) return true
    return if (PRINTED_REFERENCE.containsMatchIn(message)) {
        others + (if (balance) 1 else 0) >= 2
    } else {
        balance && others >= 2
    }
}

private fun unnamedBank(message: String): String? = "bank_sms".takeIf {
    BANK_REFERENCE.containsMatchIn(message) || OWN_ACCOUNT_MOVED.containsMatchIn(message) ||
        writtenByInstitution(message)
}

/** Case matters: "I sent", not the I of "I&M". */
private val FIRST_PERSON = Regex("""(?:^|\s)(?:I(?:['’](?:m|ve|ll|d))?|[Mm]y|[Ww]e must|[Tt]hey)\s+[A-Za-z]""")

/** The provider that speaks, or null when nobody or more than one does. */
private fun identifyOwner(rawMessage: String): String? {
    val message = withoutSenderNote(rawMessage.replace(Regex("\\s+"), " ").trim())

    // Written by a person about their own money, whatever it names.
    if (FIRST_PERSON.containsMatchIn(message) && MTN_FORMS.none { it.containsMatchIn(message) }) return null

    val first = mutableListOf<String>()
    if (MTN_FORMS.any { it.containsMatchIn(message) } || headedBy(message, MTN)) first += "mtn_momo"
    if (headedBy(message, AIRTEL)) first += "airtel_money"
    val bkForm = BK_FORMS.any { it.containsMatchIn(message) }
    for (brand in BANKS) {
        if (headedBy(message, brand) || (bkForm && brand == BANK_OF_KIGALI)) first += "bank_sms"
    }
    if (first.isNotEmpty()) return first.singleOrNull()

    // Two providers named with no heading: not certain.
    val named = (listOf(MTN, AIRTEL) + BANKS).filter {
        rx("""(?<![a-z0-9])(?:$it)(?![a-z0-9])""").containsMatchIn(message)
    }
    if (named.size > 1) return null
    if (named.isEmpty()) return unnamedBank(message)

    val second = mutableListOf<String>()
    if (speaksAs(message, MTN) || paidWith(message, MTN)) second += "mtn_momo"
    if (speaksAs(message, AIRTEL) || paidWith(message, AIRTEL)) second += "airtel_money"
    for (brand in BANKS) {
        if (speaksAs(message, brand) || accountMovementAt(message, brand)) second += "bank_sms"
    }
    // The bank that is named may only stand at the other end.
    if (second.isEmpty() && named[0] != MTN && named[0] != AIRTEL) return unnamedBank(message)
    return second.singleOrNull()
}

private val HAS_AMOUNT = rx(
    """(?:\b(?:RWF|FRW|RF)\s?[:.]?\s?\d|\d\s?(?:RWF|FRW|RF)\b)""",
)
private val REPORTS_MOVEMENT = rx(
    """\b(?:sent|paid|payment|purchased?|bought|received|transferred|transfer|debit|credit|withdrawn|withdrew|withdrawal|deposit|charged|envoy|pay|retir|re[çc]u|transf[ée]r|d[ée]bit|cr[ée]dit|yakiriye|wohereje|wakiriye|wishyuye|wabikuje|wabikije|spent|executed|recovered|deducted|wdl|moved|retrait|pr[ée]l[èe]vement|virement|chq|cash|interest|inward|money in|paiement|vers[ée]|yashyizwe|washyizwe|ashyizwe|yakuwe|yoherejwe|yabikijwe|havuyeho|hashyizweho|mwakiriye|mwohereje|mwishyuye|mwabikuje|mubikuje|mwabikije|withdr[ae]wn?|yishyuwe|[cd]r by)""",
)
private val NEVER_KEPT = rx(
    """\b(?:otp|one[- ]time|verification code|code is|do not share|promo|promotion|win|winner|congratulations|jackpot|loan|inguzanyo|overdue|eligible|statement is ready)\b""",
)

private fun reportsMoneyMoving(rawMessage: String): Boolean {
    val message = withoutSenderNote(rawMessage.replace(Regex("\\s+"), " ").trim())
    return HAS_AMOUNT.containsMatchIn(message) && REPORTS_MOVEMENT.containsMatchIn(message) &&
        !NEVER_KEPT.containsMatchIn(message)
}

private fun speaksFor(provider: String): (String) -> Boolean =
    { identifyOwner(it) == provider && reportsMoneyMoving(it) }

private fun looksLikeMtnMomo(message: String): Boolean {
    if (!Regex("\\bRWF\\b", RegexOption.IGNORE_CASE).containsMatchIn(message)) return false
    val owner = identifyOwner(message)
    if (owner != null && owner != "mtn_momo") return false
    return MTN_MARKERS.any { it.containsMatchIn(message) } ||
        MTN_VERBS.any { it.containsMatchIn(message) }
}

// Prepaid-electricity ("Cash Power") receipts from the electricity vendor's own
// SMS sender (not MTN). Port of looksLikeUtilityReceipt in providers.ts: a
// labelled 20-digit token AND the word kWh AND an RWF amount. Must come BEFORE
// MTN in the list: the English receipt contains "TxID:", which an MTN marker
// would otherwise claim.
private val UTILITY_TOKEN_LINE = Regex(
    "\\b(?:cash\\s?power\\s+token|tokeni)\\s*:?\\s*\\d{4}(?:[-\\s]\\d{4}){4}(?!\\d)",
    RegexOption.IGNORE_CASE,
)

private fun looksLikeUtilityReceipt(message: String): Boolean =
    UTILITY_TOKEN_LINE.containsMatchIn(message) &&
        Regex("\\bkwh\\b", RegexOption.IGNORE_CASE).containsMatchIn(message) &&
        Regex("\\bRWF\\b", RegexOption.IGNORE_CASE).containsMatchIn(message)

private val PROVIDER_MATCHERS: List<ProviderMatcher> = listOf(
    ProviderMatcher(
        provider = DetectedProvider(
            providerKey = "utility_receipt",
            connectorKey = "utility_receipt_sms_v1",
            channel = "sms",
        ),
        detect = ::looksLikeUtilityReceipt,
    ),
    // Before MTN, whose verbs every provider uses.
    ProviderMatcher(
        provider = DetectedProvider(
            providerKey = "airtel_money",
            connectorKey = "airtel_money_sms_v1",
            channel = "sms",
        ),
        detect = speaksFor("airtel_money"),
    ),
    ProviderMatcher(
        provider = DetectedProvider(
            providerKey = "bank_sms",
            connectorKey = "bank_sms_v1",
            channel = "sms",
        ),
        detect = speaksFor("bank_sms"),
    ),
    ProviderMatcher(
        provider = DetectedProvider(
            providerKey = "mtn_momo",
            connectorKey = "mtn_momo_sms_v1",
            channel = "sms",
        ),
        detect = ::looksLikeMtnMomo,
    ),
)

/**
 * Notifications from these packages are never a provider's financial message —
 * skip them before running any regex. This is a *denylist*, deliberately:
 * a real MoMo/bank SMS surfaces in whatever app renders it (Google Messages,
 * Samsung Messages, Xiaomi's, a carrier app, the MoMo app…), and an allowlist
 * of guessed package names silently drops transactions on any phone we didn't
 * predict. The text matcher (`detectProvider`, ADR 0009 §3) is the real gate.
 */
val IGNORED_NOTIFICATION_PACKAGES: Set<String> = setOf(
    "android",
    "com.android.systemui",
    "com.android.shell",
    "com.google.android.gms", // Play services housekeeping
    "me.oneledger.companion",
    "me.oneledger.companion.debug",
)

/** First matcher whose `detect` accepts the message, or `null` (unknown). */
fun detectProvider(message: String?): DetectedProvider? {
    val trimmed = message?.trim().orEmpty()
    if (trimmed.isEmpty()) return null
    return PROVIDER_MATCHERS.firstOrNull { it.detect(trimmed) }?.provider
}
