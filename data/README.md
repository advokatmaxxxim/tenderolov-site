# Довідники Prozorro

Джерело – репозиторій ProzorroUKR/standards (https://github.com/ProzorroUKR/standards), коміт c5dff93b785c433bb390ea36ba42e7467cef23e9 від 04.12.2026, ліцензія Apache-2.0 (`LICENSE-prozorro-standards.txt`).

- `dk021.json` – з `classifiers/dk021_uk.json`: список `[код, назва]` ДК 021:2015, відсортований за кодом (9 458 кодів).
- `methods.json` – з `codelists/tender/tender_procurement_method_type.json`: для кожного `procurementMethodType` українська назва (`name_uk`) і `procurementMethod` (open, selective, limited); порожній ключ відкинуто.
- `codes.json` – назви кодів для повної картки (`scripts/make-codes.mjs`): статуси закупівлі (`codelists/tender/tender_status.json`), предмет (`tender_main_procurement_category.json`), умови оплати (`codelists/milestones/code.json`, `title.json`, `day_type.json`), причини скасування (`codelists/cancellation_reason_type.json`), статуси договору (`codelists/contract/contract_status.json`) і скарг (`complaints/complaint_status.json`), типи документів (`document_types/*.json`), види замовників (`organizations/kind.json`), розмір учасника (`organizations/scale.json`); узято `title_uk` або `name_uk`.

Змінено лише формат (поля відібрано, порядок і стиснення JSON); тексти – без змін.
