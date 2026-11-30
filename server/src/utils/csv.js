// Turns rows into a CSV file that Excel can open.
function cell(value) {
  let text = String(value ?? '');
  // Spreadsheets run cells starting with these characters as formulas.
  // Adding ' makes sure someone's name can never act as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

// The first character (BOM) tells Excel the file uses UTF-8.
export const toCsv = (rows) => `﻿${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
