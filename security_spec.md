# Specyfikacja bezpieczeństwa Firestore (Security TDD)

## 1. Niezmienniki danych (Data Invariants)
- Dokument `/users/{userId}` należy wyłącznie do uwierzytelnionego użytkownika o `request.auth.uid == userId` i nie przechowuje danych PII (adresu e-mail, numeru telefonu).
- Dokument `/users/{userId}/books/{bookId}` może istnieć i być modyfikowany wyłącznie wtedy, gdy istnieje dokument nadrzędny `/users/{userId}` (Master Gate) oraz `request.auth.uid == userId` i `ownerId == request.auth.uid`.
- Tablica `chapters` jest ściśle ograniczona do rozmiaru `<= 150` (najdłuższa księga biblijna: Księga Psalmów ma 150 rozdziałów) i `completedCount == chapters.size()`.
- Wszystkie znaczniki czasu (`createdAt`, `updatedAt`) muszą być równe `request.time`.
- Wszystkie identyfikatory (`userId`, `bookId`, `lastBookId`) są sprawdzane wyrażeniami regularnymi i limitami długości.

## 2. „Dirty Dozen” – 12 złośliwych ładunków testowych (wszystkie muszą zwrócić `PERMISSION_DENIED`)
1. Nieautoryzowany odczyt `/users/alice` przez niezalogowanego użytkownika.
2. Odczyt `/users/alice` przez innego zalogowanego użytkownika (`bob`).
3. Próba `list` kolekcji `/users` w celu scrapowania profili innych użytkowników.
4. Utworzenie `/users/alice` z `ownerId: "bob"` (Identity Spoofing).
5. Utworzenie `/users/alice` z dodatkowym polem `isAdmin: true` (Shadow Field).
6. Utworzenie `/users/alice` z fałszywym `createdAt` po stronie klienta zamiast `request.time`.
7. Utworzenie `/users/alice` z nieprawidłowym `planMode: "10year"` lub `theme: "rainbow"`.
8. Aktualizacja `/users/alice` z próbą zmiany niemutowalnego `ownerId` lub `createdAt`.
9. Utworzenie `/users/alice/books/ps` bez istniejącego dokumentu nadrzędnego `/users/alice` (Orphaned Write).
10. Utworzenie `/users/alice/books/ps` z tablicą `chapters` zawierającą 151 elementów (Denial of Wallet / Array Overflow).
11. Utworzenie `/users/alice/books/ps` z niezgodnym `bookId: "mt"` względem ścieżki `ps` lub `chapters[0]: "hack"` (Value Poisoning).
12. Aktualizacja `/users/alice/books/ps` z `completedCount` niezgodnym z `chapters.size()` lub z polem cienia `extra: 1`.

## 3. Weryfikacja statyczna i ścieżki
- `DRAFT_firestore.rules` jest sprawdzany przez `@firebase/eslint-plugin-security-rules`.
- Po wyeliminowaniu wszelkich ostrzeżeń i błędów reguły trafiają do `/firestore.rules` i są wdrażane przez `DeployRules`.
