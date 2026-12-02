#!/usr/bin/env python3
"""Generates _locales/*/messages.json from the table below.

Edit strings here and run `python3 tools/build-locales.py`.
`$1` in a string becomes a chrome.i18n placeholder.
"""
import json
import pathlib

# key: (English, Russian)
STRINGS = {
    # Manifest
    "extName": ("Tab Grouper", "Tab Grouper"),
    "extDescription": (
        "Groups or sorts your tabs by site using Chrome's native tab groups, and closes duplicates.",
        "Группирует и сортирует вкладки по сайтам через нативные группы Chrome, закрывает дубликаты.",
    ),
    "cmdGroup": ("Group tabs by site", "Сгруппировать вкладки по сайтам"),
    "cmdSort": ("Sort tabs by site (no grouping)", "Отсортировать вкладки по сайтам (без группировки)"),
    "cmdDedupe": ("Close duplicate tabs in the window", "Закрыть дубликаты вкладок в окне"),
    "cmdUngroup": ("Ungroup all tabs in the window", "Разгруппировать все вкладки в окне"),
    "cmdUndo": ("Undo the last action", "Отменить последнее действие"),

    # Popup: actions
    "actionGroup": ("Group tabs", "Сгруппировать вкладки"),
    "actionSortHint": (
        "Line up ungrouped tabs by site without creating groups",
        "Выстроить вкладки вне групп по сайтам, не создавая групп",
    ),
    "actionDedupeHint": (
        "Close tabs whose URL is already open in this window",
        "Закрыть вкладки, чей адрес уже открыт в этом окне",
    ),
    "undo_group": ("Undo grouping", "Отменить группировку"),
    "undo_sort": ("Undo sorting", "Отменить сортировку"),
    "undo_dedupe": ("Reopen closed duplicates", "Вернуть закрытые дубликаты"),
    "undo_ungroup": ("Undo ungrouping", "Отменить разгруппировку"),

    # Popup: preview of the groups this window would get
    "previewTitle": ("This window", "Это окно"),
    "previewEmpty": ("No site has enough tabs for a group yet", "Пока ни у одного сайта не хватает вкладок для группы"),
    "moreGroups": ("+$1 more", "ещё $1"),
    "restUngrouped": ("ungrouped: $1", "вне групп: $1"),
    "restPinned": ("pinned: $1", "закреплено: $1"),
    "restInternal": ("browser pages: $1", "служебные: $1"),
    "tabs_one": ("$1 tab", "$1 вкладка"),
    "tabs_few": ("$1 tabs", "$1 вкладки"),
    "tabs_many": ("$1 tabs", "$1 вкладок"),
    "tabs_other": ("$1 tabs", "$1 вкладки"),
    "groupSites_one": ("Group $1 site", "Сгруппировать $1 сайт"),
    "groupSites_few": ("Group $1 sites", "Сгруппировать $1 сайта"),
    "groupSites_many": ("Group $1 sites", "Сгруппировать $1 сайтов"),
    "groupSites_other": ("Group $1 sites", "Сгруппировать $1 сайта"),
    "tileSort": ("Sort", "Сортировать"),
    "tileDedupe": ("Duplicates", "Дубликаты"),
    "tileUngroup": ("Ungroup", "Разгруппировать"),
    "siteToggle": ("Group this site", "Группировать этот сайт"),
    "quickSettings": ("Settings", "Настройки"),

    # Popup: quick settings
    "popupAutoGroup": ("Auto-group new tabs", "Автогруппировка"),
    "popupMinTabs": ("Minimum tabs", "Минимум вкладок"),
    "fewer": ("Fewer", "Меньше"),
    "more": ("More", "Больше"),
    "groupName": ("Group name", "Название группы"),
    "popupGroupName": ("Group name", "Название"),
    "titleNone": ("No name, color only", "Без названия, только цвет"),
    "groupNameDesc": (
        "Choose the dot to leave site groups without a name, as colored dots. Custom groups keep their names.",
        "Точка — группы сайтов без названия, только цветом. Свои группы сохраняют названия.",
    ),
    "popupSortGroups": ("Sort groups A–Z", "Группы по алфавиту"),
    "popupAllSettings": (
        "All settings: exclusions, suffixes, shortcuts →",
        "Все настройки: исключения, зоны, клавиши →",
    ),

    # Status messages
    "statusSaved": ("Saved", "Сохранено"),
    "statusSaveFailed": ("Could not save", "Не удалось сохранить"),
    "statusSaveFailedDetail": ("Could not save: $1", "Не удалось сохранить: $1"),
    "statusSiteExcluded": ("Site excluded", "Сайт исключён"),
    "statusSiteIncluded": ("Site included again", "Сайт снова группируется"),
    "statusFailed": ("Failed, see the extension console", "Не получилось, см. консоль расширения"),
    "statusNoResponse": ("Background script did not respond", "Фоновый скрипт не ответил"),
    "statusGrouping": ("Grouping…", "Группирую…"),
    "statusSorting": ("Sorting…", "Сортирую…"),
    "statusClosing": ("Closing…", "Закрываю…"),
    "statusUngrouping": ("Ungrouping…", "Разгруппировываю…"),
    "statusDone": ("Done", "Готово"),
    "statusNoDuplicates": ("No duplicates", "Дубликатов нет"),
    "statusUndoing": ("Undoing…", "Отменяю…"),
    "statusUndone": ("Restored", "Восстановлено"),
    "statusNothingToUndo": ("Nothing to undo", "Нечего отменять"),
    # Plural forms, picked with Intl.PluralRules (Russian has one/few/many).
    "closedDuplicates_one": ("Closed $1 duplicate", "Закрыт $1 дубликат"),
    "closedDuplicates_few": ("Closed $1 duplicates", "Закрыто $1 дубликата"),
    "closedDuplicates_many": ("Closed $1 duplicates", "Закрыто $1 дубликатов"),
    "closedDuplicates_other": ("Closed $1 duplicates", "Закрыто $1 дубликата"),
    "statusReset": ("Settings reset", "Настройки сброшены"),
    "statusResetFailed": ("Could not reset: $1", "Не удалось сбросить: $1"),

    # Options page
    "optionsTitle": ("Tab Grouper — Settings", "Tab Grouper — настройки"),
    "optionsSubtitle": (
        "Changes apply the next time you group or sort tabs.",
        "Изменения применяются при следующей группировке или сортировке.",
    ),
    "sectionGrouping": ("Grouping", "Группировка"),
    "autoGroupTitle": ("Auto-group new tabs", "Автоматически группировать вкладки"),
    "autoGroupDesc": (
        "When a tab opens a site, it joins that site's group. The group is created once the site has enough tabs. Tabs in your own groups are left alone.",
        "Когда вкладка открывает сайт, она попадает в группу этого сайта. Группа создаётся, когда у сайта набирается достаточно вкладок. Вкладки в ваших собственных группах не трогаются.",
    ),
    "minTabsTitle": ("Minimum tabs per group", "Минимум вкладок для группы"),
    "minTabsDesc": ("Sites with fewer tabs stay ungrouped.", "Сайты с меньшим числом вкладок остаются вне групп."),
    "excludedTitle": ("Never group these sites", "Не группировать сайты"),
    "excludedDescHtml": (
        "One per line. You can paste a URL or a subdomain: <code>mail.google.com</code> excludes all of <code>google.com</code>.",
        "По одному на строку. Можно вставить ссылку или поддомен: <code>mail.google.com</code> исключит весь <code>google.com</code>.",
    ),
    "sectionRules": ("Custom groups", "Свои группы"),
    "rulesTitle": ("Group these sites together", "Объединять сайты в одну группу"),
    "rulesDescHtml": (
        "One group per line: <code>name: site, site</code>. For example, <code>code: github.com, gitlab.com</code> puts both sites into a group called <code>code</code>. These sites are also sorted together.",
        "По одной группе на строку: <code>название: сайт, сайт</code>. Например, <code>code: github.com, gitlab.com</code> соберёт оба сайта в группу <code>code</code>. При сортировке эти сайты тоже встают рядом.",
    ),
    "invalidRule": ("Expected “name: site, site”: $1", "Ожидается «название: сайт, сайт»: $1"),
    "sectionNames": ("Names and colors", "Названия и цвета"),
    "keepColorsTitle": ("Keep existing group colors", "Не перекрашивать существующие группы"),
    "keepColorsDesc": (
        "Keeps colors you picked by hand. New groups still get a color based on the domain.",
        "Сохраняет цвет, который вы выбрали вручную. Новые группы всё равно получают цвет по домену.",
    ),
    "sectionOrder": ("Order and layout", "Порядок и вид"),
    "sortGroupsTitle": ("Sort groups alphabetically", "Сортировать группы по алфавиту"),
    "sortGroupsDesc": (
        "Groups go right after pinned tabs; ungrouped tabs go to the end.",
        "Группы встают сразу после закреплённых вкладок, остальные вкладки — в конце.",
    ),
    "collapseTitle": ("Collapse inactive groups", "Сворачивать неактивные группы"),
    "collapseDesc": (
        "Only the group with the current tab stays expanded.",
        "Раскрытой остаётся только группа с текущей вкладкой.",
    ),
    "sectionSuffixes": ("Two-part domain suffixes", "Составные доменные зоны"),
    "suffixesTitle": ("Extra suffixes", "Дополнительные суффиксы"),
    "suffixesDescHtml": (
        "Two-part suffixes missing from the built-in list. For example, with <code>com.ng</code> the address <code>shop.jumia.com.ng</code> goes to the <code>jumia</code> group instead of <code>com</code>.",
        "Зоны из двух частей, которых нет во встроенном списке. Например, с <code>com.ng</code> адрес <code>shop.jumia.com.ng</code> попадёт в группу <code>jumia</code>, а не <code>com</code>.",
    ),
    "invalidSuffix": ("Not a two-part suffix: $1", "Не похоже на зону из двух частей: $1"),
    "invalidDomain": ("Could not parse: $1", "Не удалось распознать: $1"),
    "sectionShortcuts": ("Keyboard shortcuts", "Горячие клавиши"),
    "changeShortcuts": ("Change in chrome://extensions/shortcuts", "Изменить в chrome://extensions/shortcuts"),
    "shortcutNotSet": ("not set", "не назначено"),
    "resetSettings": ("Reset settings", "Сбросить настройки"),
    "resetConfirm": ("Reset all settings to their defaults?", "Вернуть все настройки по умолчанию?"),
}


def entry(text):
    if "$1" not in text:
        return {"message": text}
    return {"message": text.replace("$1", "$value$"), "placeholders": {"value": {"content": "$1"}}}


root = pathlib.Path(__file__).resolve().parent.parent / "_locales"
for i, lang in enumerate(["en", "ru"]):
    data = {key: entry(pair[i]) for key, pair in STRINGS.items()}
    out = root / lang / "messages.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{out.relative_to(root.parent)}: {len(data)} messages")
