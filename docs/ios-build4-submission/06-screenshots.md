# Screenshots

Take all of them on Build 4, with invented data. Remove the ten old pictures **and** the old
preview video first.

## Sizes

| Set | Size, portrait | Note |
|---|---|---|
| Large (6.9-inch) | 1320 x 2868 | iPhone 16, 17 or 18 Pro Max. Send this set |
| Medium (6.1-inch) | 1206 x 2622 | iPhone 16 Pro, 17, 17 Pro or 18 Pro. Apple marks this size as required |

PNG or JPEG, no transparency, 1 to 10 for each size and language
([Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)).

## The pictures

| # | Screen | Data | English caption | French caption | Paid plan label |
|---|---|---|---|---|---|
| 1 | Home | Demo Personal | Your money, in one clear record | Votre argent, dans un carnet clair | No |
| 2 | Transactions | Demo Personal, this month | Every entry, in one list | Toutes vos opérations, dans une liste | No |
| 3 | Add a transaction | An expense of RWF 8,500, "Corner Cafe", not saved | Add spending in a few taps | Ajoutez une dépense en quelques gestes | No |
| 4 | More > Categories | Demo Personal, this month | See where it goes | Voyez où va votre argent | No |
| 5 | Plan | Budget from the script | Know what is left to spend | Sachez ce qu’il vous reste | **Yes** |
| 6 | More > Goals | Emergency fund and New laptop | Follow your savings goals | Suivez vos objectifs d’épargne | **Yes** |
| 7 | Transactions | Demo Business | Keep business money apart | Gardez l’argent de l’entreprise à part | **No** (Free has it too) |
| 8 | More > Import a statement, preview step | A made-up CSV of five rows | Bring in past records from a CSV file | Importez vos anciennes opérations en CSV | No |
| 9 | More > Automatic Tracking, step 1 | Not set up yet | Record MTN MoMo messages with a Shortcut | Enregistrez vos messages MTN MoMo avec un raccourci | No. **Only if MT-16 passes** |
| 10 | More > Settings > Delete account | None | Export or delete your data | Exportez ou supprimez vos données | No |

- On 5 and 6 print **"Paid plan"** (French: **"Formule payante"**) next to the caption, large
  enough to read.
- French pictures need the app in French: More > Settings > Language.
- Do not show the plan screen, a price, a real name or number, the dialler, or another
  phone's system.
- Use a separate picture account, made with the data script (`DEMO_EMAIL`). The device-test
  account holds test entries, and the reviewer account must stay untouched.
- 5 and 6 need a paid plan. Give the picture account's Demo Personal free Personal Plus access
  in the platform console, then run the script again with `DEMO_PASSWORD` set: it adds the
  budget and goals.

## Which need Build 4

All ten, and the six [product pictures](04-products.md#what-each-picture-must-show). Pictures
1, 2, 5, 7 and the product pictures depend on screens still being fixed, so take them from the
final build.

**Left to spend widget:** do not picture it until MT-20 passes. It would also need the paid label.

## Check

- [ ] Each picture matches a screen in the attached build.
- [ ] 5 and 6 carry the label in both languages.
- [ ] The file size is right: `sips -g pixelWidth -g pixelHeight -g hasAlpha *.png`.
