## Purpose

A local single-page interface for managing a group's participants and expenses and reading balances and settlement transfers, with every number taken from the v2.0.0 engine.

## ADDED Requirements

### Requirement: FR-23
The application SHALL satisfy FR-23: Add, rename and remove participants; names are 1 to 40 characters after trimming and unique without regard to case; a participant used by an expense can't be removed. Verification: acceptance-test.

#### Scenario: Duplicate name rejected
- **WHEN** the group has Ana and the user adds `ana` (UI-2)
- **THEN** the name field shows "Ana is already in the group" and nobody is added

#### Scenario: Participant in use
- **WHEN** the user removes Drew in the demonstration scenario (UI-4)
- **THEN** Drew stays and the message names the expenses Fuel and Dinner

### Requirement: FR-24
The application SHALL satisfy FR-24: Create, edit and delete expenses with an optional description, an amount and a payer chosen from the participants. Verification: acceptance-test.

#### Scenario: Edit an expense
- **WHEN** Dinner in the demonstration scenario is changed to 200.00 paid by Blake (UI-8)
- **THEN** the total is 926.30 and the transfers are Casey pays Alex 202.10, Drew pays Alex 30.80, Drew pays Blake 154.20

### Requirement: FR-25
The application SHALL satisfy FR-25: Offer three split modes per expense: everyone (no split, group pool), selected participants (equal split) and weights (weighted split with whole-number weights of at least 1). Verification: acceptance-test.

#### Scenario: Weighted expense
- **WHEN** Cleo pays 1.00 split by weight Ana 1, Ben 2, Cleo 4 after the UI-6 expenses (UI-7)
- **THEN** the shares are 3.48, 16.12 and 16.40

### Requirement: FR-26
The application SHALL satisfy FR-26: Show the total and, for every participant, the paid amount, share and balance exactly as returned by the engine. Verification: acceptance-test.

#### Scenario: Demonstration results
- **WHEN** the page opens (UI-1)
- **THEN** the total is 940.85 and Alex's balance is +229.26

### Requirement: FR-27
The application SHALL satisfy FR-27: Always request settlement and show the engine's transfers in engine order with participant names, or an explicit settled-up message when there are none. Verification: acceptance-test.

#### Scenario: Settled up
- **WHEN** Ana and Ben each pay 5.00 for everyone (UI-15)
- **THEN** the page shows "Everyone is settled up" and no transfers

### Requirement: FR-28
The application SHALL satisfy FR-28: Open with the demonstration scenario and offer Load demo and Start empty. Verification: acceptance-test.

#### Scenario: Start empty and reload the demo
- **WHEN** the user clicks Start empty and then Load demo (UI-16)
- **THEN** the page first shows the empty state without calling the engine, then the demonstration scenario

### Requirement: FR-29
The application SHALL satisfy FR-29: Validate form input next to each field before anything is sent, and show any engine error document as a plain-language banner that names the error code. Verification: acceptance-test.

#### Scenario: Invalid amount
- **WHEN** the amount is `1.234` (UI-10)
- **THEN** a message appears next to the amount, Save is disabled and no request is sent

#### Scenario: Engine rejection
- **WHEN** the expenses add up to more than the supported total (UI-13)
- **THEN** an alert names `TOTAL_OVERFLOW` and the previous results are marked out of date

### Requirement: FR-31
The application SHALL satisfy FR-31: Accept amounts with up to 2 decimal places, convert them to integer minor units exactly, and show every amount with 2 decimal places and exact digits up to the signed 64-bit maximum. Verification: acceptance-test.

#### Scenario: Largest amount
- **WHEN** Ana pays 92233720368547758.07 for Ana and Ben (UI-14)
- **THEN** Ana's share is shown as 46,116,860,184,273,879.04 and Ben's as 46,116,860,184,273,879.03

### Requirement: NFR-10
The application SHALL satisfy NFR-10: The page is usable from 360 to 1600 CSS pixels wide without horizontal scrolling, with two columns from 1024 pixels and one column below. Verification: acceptance-test.

#### Scenario: Mobile layout
- **WHEN** the page is shown at 390 by 844 pixels (UI-17)
- **THEN** there is no horizontal scrolling and the results follow the expenses

### Requirement: NFR-11
The application SHALL satisfy NFR-11: Every control has an accessible name, everything works with the keyboard, focus is visible, contrast meets WCAG 2.2 AA, field errors are linked to their fields and banners are alerts. Verification: acceptance-test.

#### Scenario: Keyboard only
- **WHEN** the UI-5 flow is completed with the keyboard only (UI-18)
- **THEN** it succeeds and every focused control shows a visible outline
