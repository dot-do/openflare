/**
 * Minimal In-Memory SQL Engine
 *
 * Provides SQL API compatibility with a lightweight in-memory implementation.
 * Supports CREATE TABLE, INSERT, SELECT, UPDATE, DELETE operations.
 *
 * @module @openflare/do/state/minimal-sql-engine
 */
import { sqlInjectionValidator } from './sql-injection-validator.js';
/**
 * Minimal SQL engine for compatibility with sql.exec() API
 */
export class MinimalSQLEngine {
    tables = new Map();
    exec(sql, params) {
        const normalizedSql = sql.trim();
        const upperSql = normalizedSql.toUpperCase();
        // Validate SQL for injection attacks before execution
        sqlInjectionValidator.validateSQL(normalizedSql, params);
        if (upperSql.startsWith('CREATE TABLE')) {
            return this.createTable(normalizedSql);
        }
        if (upperSql.startsWith('INSERT')) {
            return this.insert(normalizedSql, params);
        }
        if (upperSql.startsWith('SELECT')) {
            return this.select(normalizedSql, params);
        }
        if (upperSql.startsWith('UPDATE')) {
            return this.update(normalizedSql, params);
        }
        if (upperSql.startsWith('DELETE')) {
            return this.delete(normalizedSql, params);
        }
        if (upperSql.startsWith('PRAGMA')) {
            return { rows: [], changes: 0 }; // Ignore pragmas
        }
        throw new Error(`Unsupported SQL: ${sql}`);
    }
    createTable(sql) {
        // Simple CREATE TABLE parsing
        const match = sql.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"([^"]+)"|(\w+))\s*\(([\s\S]+)\)/i);
        if (!match) {
            throw new Error(`Invalid CREATE TABLE syntax: ${sql}`);
        }
        const tableName = match[1] || match[2];
        const columnDefs = match[3];
        const columns = [];
        const foreignKeys = [];
        // Split by comma but handle nested parentheses for REFERENCES clause
        const parts = this.splitColumnDefs(columnDefs);
        for (const part of parts) {
            const trimmed = part.trim();
            // Parse FOREIGN KEY constraint
            // Format: FOREIGN KEY (col1, col2) REFERENCES table(col1, col2) [ON DELETE ...] [ON UPDATE ...]
            const fkMatch = trimmed.match(/^(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+(?:"([^"]+)"|(\w+))\s*\(([^)]+)\)(.*)$/i);
            if (fkMatch) {
                const fkColumns = fkMatch[1].split(',').map((c) => c.trim());
                const refTable = fkMatch[2] || fkMatch[3];
                const refColumns = fkMatch[4].split(',').map((c) => c.trim());
                const options = fkMatch[5] || '';
                const onDelete = this.parseFKAction(options, 'DELETE');
                const onUpdate = this.parseFKAction(options, 'UPDATE');
                foreignKeys.push({
                    columns: fkColumns,
                    referencedTable: refTable,
                    referencedColumns: refColumns,
                    onDelete,
                    onUpdate,
                });
                continue;
            }
            // Skip other constraints like PRIMARY KEY, UNIQUE, CHECK
            if (/^(PRIMARY|UNIQUE|CHECK|CONSTRAINT)/i.test(trimmed)) {
                continue;
            }
            // Parse inline REFERENCES on column definition
            // Format: column_name TYPE REFERENCES table(column) [ON DELETE ...] [ON UPDATE ...]
            const inlineRefMatch = trimmed.match(/^(\w+)\s+(\w+)(?:\s+[^R]*)?REFERENCES\s+(?:"([^"]+)"|(\w+))\s*\(([^)]+)\)(.*)$/i);
            if (inlineRefMatch) {
                const colName = inlineRefMatch[1];
                const colType = inlineRefMatch[2];
                const refTable = inlineRefMatch[3] || inlineRefMatch[4];
                const refColumn = inlineRefMatch[5].trim();
                const options = inlineRefMatch[6] || '';
                columns.push({
                    name: colName,
                    type: colType.toUpperCase(),
                });
                const onDelete = this.parseFKAction(options, 'DELETE');
                const onUpdate = this.parseFKAction(options, 'UPDATE');
                foreignKeys.push({
                    columns: [colName],
                    referencedTable: refTable,
                    referencedColumns: [refColumn],
                    onDelete,
                    onUpdate,
                });
                continue;
            }
            // Parse regular column definition
            const colMatch = trimmed.match(/^(\w+)\s+(\w+)/);
            if (colMatch) {
                columns.push({
                    name: colMatch[1],
                    type: colMatch[2].toUpperCase(),
                });
            }
        }
        this.tables.set(tableName, {
            columns,
            rows: new Map(),
            autoIncrement: 1,
            foreignKeys,
        });
        return { rows: [], changes: 0 };
    }
    /**
     * Split column definitions handling nested parentheses
     */
    splitColumnDefs(defs) {
        const parts = [];
        let current = '';
        let parenDepth = 0;
        for (const char of defs) {
            if (char === '(') {
                parenDepth++;
                current += char;
            }
            else if (char === ')') {
                parenDepth--;
                current += char;
            }
            else if (char === ',' && parenDepth === 0) {
                parts.push(current.trim());
                current = '';
            }
            else {
                current += char;
            }
        }
        if (current.trim()) {
            parts.push(current.trim());
        }
        return parts;
    }
    /**
     * Parse ON DELETE or ON UPDATE action from options string
     */
    parseFKAction(options, actionType) {
        const regex = new RegExp(`ON\\s+${actionType}\\s+(CASCADE|SET\\s+NULL|RESTRICT|NO\\s+ACTION)`, 'i');
        const match = options.match(regex);
        if (match) {
            const action = match[1].toUpperCase().replace(/\s+/g, ' ');
            if (action === 'CASCADE')
                return 'CASCADE';
            if (action === 'SET NULL')
                return 'SET NULL';
            if (action === 'RESTRICT')
                return 'RESTRICT';
        }
        return 'NO ACTION';
    }
    /**
     * Validate foreign key constraints for a row being inserted or updated
     * @throws Error if FK constraint is violated
     */
    validateForeignKeys(tableName, row) {
        const table = this.tables.get(tableName);
        if (!table || table.foreignKeys.length === 0) {
            return;
        }
        for (const fk of table.foreignKeys) {
            // Get the values for the FK columns from the row
            const fkValues = fk.columns.map((col) => row[col]);
            // If all FK values are null, skip validation (NULL is allowed unless NOT NULL constraint)
            if (fkValues.every((v) => v === null || v === undefined)) {
                continue;
            }
            // Get the referenced table
            const refTable = this.tables.get(fk.referencedTable);
            if (!refTable) {
                throw new Error(`FOREIGN KEY constraint failed: referenced table "${fk.referencedTable}" does not exist`);
            }
            // Check if the referenced row exists
            let found = false;
            for (const refRow of refTable.rows.values()) {
                const refValues = fk.referencedColumns.map((col) => refRow[col]);
                // Compare all FK values with referenced values
                if (fkValues.length === refValues.length &&
                    fkValues.every((v, i) => v === refValues[i])) {
                    found = true;
                    break;
                }
            }
            if (!found) {
                const fkColStr = fk.columns.join(', ');
                const fkValStr = fkValues
                    .map((v) => (v === null ? 'NULL' : String(v)))
                    .join(', ');
                throw new Error(`FOREIGN KEY constraint failed: ` +
                    `(${fkColStr}) = (${fkValStr}) has no matching row in table "${fk.referencedTable}"`);
            }
        }
    }
    /**
     * Handle ON DELETE actions for foreign key constraints
     * Called before deleting a row to cascade or restrict based on FK rules
     * @throws Error if deletion is restricted by FK constraint
     */
    handleForeignKeyOnDelete(tableName, deletedRow) {
        // Find all tables that reference this table
        for (const [childTableName, childTable] of this.tables) {
            for (const fk of childTable.foreignKeys) {
                if (fk.referencedTable !== tableName) {
                    continue;
                }
                // Get the referenced values from the row being deleted
                const deletedValues = fk.referencedColumns.map((col) => deletedRow[col]);
                // Find child rows that reference this row
                const affectedChildRows = [];
                for (const [id, childRow] of childTable.rows) {
                    const childFkValues = fk.columns.map((col) => childRow[col]);
                    if (childFkValues.length === deletedValues.length &&
                        childFkValues.every((v, i) => v === deletedValues[i])) {
                        affectedChildRows.push([id, childRow]);
                    }
                }
                if (affectedChildRows.length === 0) {
                    continue;
                }
                // Apply ON DELETE action
                switch (fk.onDelete) {
                    case 'RESTRICT':
                    case 'NO ACTION':
                        throw new Error(`FOREIGN KEY constraint failed: cannot delete from "${tableName}" ` +
                            `because rows in "${childTableName}" reference it`);
                    case 'CASCADE':
                        // Delete all affected child rows (recursively)
                        for (const [id, childRow] of affectedChildRows) {
                            // First handle cascades from this child row
                            this.handleForeignKeyOnDelete(childTableName, childRow);
                            // Then delete the child row
                            childTable.rows.delete(id);
                        }
                        break;
                    case 'SET NULL':
                        // Set FK columns to NULL in affected child rows
                        for (const [id, childRow] of affectedChildRows) {
                            for (const col of fk.columns) {
                                childRow[col] = null;
                            }
                            childTable.rows.set(id, childRow);
                        }
                        break;
                }
            }
        }
    }
    /**
     * Handle ON UPDATE actions for foreign key constraints
     * Called before updating a row to cascade or restrict based on FK rules
     * @throws Error if update is restricted by FK constraint
     */
    handleForeignKeyOnUpdate(tableName, oldRow, newRow) {
        // Find all tables that reference this table
        for (const [childTableName, childTable] of this.tables) {
            for (const fk of childTable.foreignKeys) {
                if (fk.referencedTable !== tableName) {
                    continue;
                }
                // Check if the referenced columns are being changed
                const oldValues = fk.referencedColumns.map((col) => oldRow[col]);
                const newValues = fk.referencedColumns.map((col) => newRow[col]);
                // If referenced columns haven't changed, no action needed
                if (oldValues.every((v, i) => v === newValues[i])) {
                    continue;
                }
                // Find child rows that reference the old values
                const affectedChildRows = [];
                for (const [id, childRow] of childTable.rows) {
                    const childFkValues = fk.columns.map((col) => childRow[col]);
                    if (childFkValues.length === oldValues.length &&
                        childFkValues.every((v, i) => v === oldValues[i])) {
                        affectedChildRows.push([id, childRow]);
                    }
                }
                if (affectedChildRows.length === 0) {
                    continue;
                }
                // Apply ON UPDATE action
                switch (fk.onUpdate) {
                    case 'RESTRICT':
                    case 'NO ACTION':
                        throw new Error(`FOREIGN KEY constraint failed: cannot update "${tableName}" ` +
                            `because rows in "${childTableName}" reference it`);
                    case 'CASCADE':
                        // Update FK columns in affected child rows
                        for (const [id, childRow] of affectedChildRows) {
                            for (let i = 0; i < fk.columns.length; i++) {
                                childRow[fk.columns[i]] = newValues[i];
                            }
                            childTable.rows.set(id, childRow);
                        }
                        break;
                    case 'SET NULL':
                        // Set FK columns to NULL in affected child rows
                        for (const [id, childRow] of affectedChildRows) {
                            for (const col of fk.columns) {
                                childRow[col] = null;
                            }
                            childTable.rows.set(id, childRow);
                        }
                        break;
                }
            }
        }
    }
    insert(sql, params) {
        // Check for multi-value INSERT: INSERT INTO t (cols) VALUES (v1), (v2), ...
        const multiMatch = sql.match(/INSERT\s+INTO\s+(?:"([^"]+)"|(\w+))\s*\(([^)]+)\)\s*VALUES\s*(.*)/is);
        if (multiMatch) {
            const tableName = multiMatch[1] || multiMatch[2];
            const columnList = multiMatch[3].split(',').map((c) => c.trim());
            const valuesStr = multiMatch[4];
            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table not found: ${tableName}`);
            }
            // Parse multiple value sets: (v1, v2), (v3, v4)
            const valueSets = [];
            const valueSetRegex = /\(([^)]+)\)/g;
            let valueSetMatch;
            while ((valueSetMatch = valueSetRegex.exec(valuesStr)) !== null) {
                valueSets.push(valueSetMatch[1].split(',').map((v) => v.trim()));
            }
            if (valueSets.length === 0) {
                throw new Error(`Invalid INSERT VALUES syntax: ${sql}`);
            }
            let paramIdx = 0;
            let changes = 0;
            for (const valueList of valueSets) {
                const row = {};
                for (let i = 0; i < columnList.length; i++) {
                    const col = columnList[i];
                    const val = i < valueList.length ? valueList[i] : 'NULL';
                    if (val === '?') {
                        row[col] = params[paramIdx++];
                    }
                    else if (val.startsWith("'") && val.endsWith("'")) {
                        row[col] = val.slice(1, -1);
                    }
                    else if (!isNaN(Number(val))) {
                        row[col] = Number(val);
                    }
                    else if (val.toUpperCase() === 'NULL') {
                        row[col] = null;
                    }
                    else {
                        row[col] = val;
                    }
                }
                // Auto-generate ID if not provided
                const idCol = table.columns.find((c) => c.name.toLowerCase() === 'id' && c.type === 'INTEGER');
                if (idCol && row[idCol.name] === undefined) {
                    row[idCol.name] = table.autoIncrement++;
                }
                // Validate foreign key constraints before inserting
                this.validateForeignKeys(tableName, row);
                const id = row['id'] ?? table.autoIncrement++;
                table.rows.set(String(id), row);
                changes++;
            }
            return { rows: [], changes };
        }
        // Try INSERT INTO t VALUES format (no column list)
        const noColMatch = sql.match(/INSERT\s+INTO\s+(?:"([^"]+)"|(\w+))\s+VALUES\s*\(([^)]+)\)/i);
        if (noColMatch) {
            const tableName = noColMatch[1] || noColMatch[2];
            const valueList = noColMatch[3].split(',').map((v) => v.trim());
            const table = this.tables.get(tableName);
            if (!table) {
                throw new Error(`Table not found: ${tableName}`);
            }
            const columnList = table.columns.map((c) => c.name);
            const row = {};
            let paramIdx = 0;
            for (let i = 0; i < columnList.length; i++) {
                const col = columnList[i];
                const val = i < valueList.length ? valueList[i] : 'NULL';
                if (val === '?') {
                    row[col] = params[paramIdx++];
                }
                else if (val.startsWith("'") && val.endsWith("'")) {
                    row[col] = val.slice(1, -1);
                }
                else if (!isNaN(Number(val))) {
                    row[col] = Number(val);
                }
                else if (val.toUpperCase() === 'NULL') {
                    row[col] = null;
                }
                else {
                    row[col] = val;
                }
            }
            const idCol = table.columns.find((c) => c.name.toLowerCase() === 'id' && c.type === 'INTEGER');
            if (idCol && row[idCol.name] === undefined) {
                row[idCol.name] = table.autoIncrement++;
            }
            // Validate foreign key constraints before inserting
            this.validateForeignKeys(tableName, row);
            const id = row['id'] ?? table.autoIncrement++;
            table.rows.set(String(id), row);
            return { rows: [], changes: 1 };
        }
        throw new Error(`Invalid INSERT syntax: ${sql}`);
    }
    select(sql, params) {
        // Simple SELECT * FROM table WHERE col = ?
        const fromMatch = sql.match(/FROM\s+(?:"([^"]+)"|(\w+))/i);
        if (!fromMatch) {
            // Handle SELECT 1 as value (constant expression)
            const constMatch = sql.match(/SELECT\s+(.+)/i);
            if (constMatch) {
                const expr = constMatch[1].trim();
                // Parse expressions like "1 as value"
                const aliasMatch = expr.match(/(\d+)\s+as\s+(\w+)/i);
                if (aliasMatch) {
                    return {
                        rows: [{ [aliasMatch[2]]: Number(aliasMatch[1]) }],
                        changes: 0,
                    };
                }
            }
            return { rows: [], changes: 0 };
        }
        const tableName = fromMatch[1] || fromMatch[2];
        const table = this.tables.get(tableName);
        if (!table) {
            throw new Error(`Table not found: ${tableName}`);
        }
        let rows = Array.from(table.rows.values());
        // Parse WHERE clause
        const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER|\s+LIMIT|\s*$)/i);
        if (whereMatch) {
            rows = this.filterRows(rows, whereMatch[1], params);
        }
        // Parse ORDER BY
        const orderMatch = sql.match(/ORDER\s+BY\s+(\w+)(?:\s+(ASC|DESC))?/i);
        if (orderMatch) {
            const col = orderMatch[1];
            const desc = orderMatch[2]?.toUpperCase() === 'DESC';
            rows = rows.sort((a, b) => {
                const aVal = a[col];
                const bVal = b[col];
                if (aVal === bVal)
                    return 0;
                if (aVal === null || aVal === undefined)
                    return desc ? -1 : 1;
                if (bVal === null || bVal === undefined)
                    return desc ? 1 : -1;
                const cmp = aVal < bVal ? -1 : 1;
                return desc ? -cmp : cmp;
            });
        }
        // Parse LIMIT
        const limitMatch = sql.match(/LIMIT\s+(\d+)/i);
        if (limitMatch) {
            rows = rows.slice(0, Number(limitMatch[1]));
        }
        return { rows, changes: 0 };
    }
    update(sql, params) {
        const match = sql.match(/UPDATE\s+(?:"([^"]+)"|(\w+))\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/i);
        if (!match) {
            throw new Error(`Invalid UPDATE syntax: ${sql}`);
        }
        const tableName = match[1] || match[2];
        const setClause = match[3];
        const whereClause = match[4];
        const table = this.tables.get(tableName);
        if (!table) {
            throw new Error(`Table not found: ${tableName}`);
        }
        let rows = Array.from(table.rows.entries());
        // Count params used in SET clause
        const setParams = (setClause.match(/\?/g) || []).length;
        let paramIdx = 0;
        // Parse SET assignments
        const assignments = setClause.split(',').map((a) => {
            const [col, expr] = a.split('=').map((s) => s.trim());
            return { col, expr };
        });
        // Apply WHERE filter
        if (whereClause) {
            const whereParams = params.slice(setParams);
            rows = rows.filter(([_, row]) => this.evaluateCondition(row, whereClause, whereParams));
        }
        // Apply updates
        let changes = 0;
        for (const [id, row] of rows) {
            // Clone the original row - work on the copy so if FK check fails, original is unchanged
            const oldRow = { ...row };
            const newRow = { ...row };
            paramIdx = 0;
            for (const { col, expr } of assignments) {
                if (expr === '?') {
                    newRow[col] = params[paramIdx++];
                }
                else if (expr.includes('+')) {
                    // Handle col + ?
                    const addMatch = expr.match(/(\w+)\s*\+\s*(.+)/);
                    if (addMatch) {
                        const baseCol = addMatch[1];
                        const addExpr = addMatch[2].trim();
                        const addVal = addExpr === '?' ? Number(params[paramIdx++]) : Number(addExpr);
                        newRow[col] = Number(newRow[baseCol] ?? 0) + addVal;
                    }
                }
                else if (expr.toUpperCase() === 'NULL') {
                    newRow[col] = null;
                }
                else if (expr.startsWith("'")) {
                    newRow[col] = expr.slice(1, -1);
                }
                else if (!isNaN(Number(expr))) {
                    newRow[col] = Number(expr);
                }
            }
            // Handle ON UPDATE actions for child tables that reference this row
            // This may throw if RESTRICT/NO ACTION and child rows exist
            this.handleForeignKeyOnUpdate(tableName, oldRow, newRow);
            // Validate that the new FK values (if this row has FKs) still reference valid parents
            this.validateForeignKeys(tableName, newRow);
            // All checks passed, now apply the update
            table.rows.set(id, newRow);
            changes++;
        }
        return { rows: [], changes };
    }
    delete(sql, params) {
        const match = sql.match(/DELETE\s+FROM\s+(?:"([^"]+)"|(\w+))(?:\s+WHERE\s+(.+))?$/i);
        if (!match) {
            throw new Error(`Invalid DELETE syntax: ${sql}`);
        }
        const tableName = match[1] || match[2];
        const whereClause = match[3];
        const table = this.tables.get(tableName);
        if (!table) {
            throw new Error(`Table not found: ${tableName}`);
        }
        let changes = 0;
        if (whereClause) {
            const rowsToDelete = [];
            for (const [id, row] of table.rows) {
                if (this.evaluateCondition(row, whereClause, params)) {
                    rowsToDelete.push([id, row]);
                }
            }
            // Handle ON DELETE actions for each row
            for (const [id, row] of rowsToDelete) {
                // This may throw if RESTRICT/NO ACTION and child rows exist
                this.handleForeignKeyOnDelete(tableName, row);
                table.rows.delete(id);
                changes++;
            }
        }
        else {
            // Handle ON DELETE for all rows
            const allRows = Array.from(table.rows.entries());
            for (const [id, row] of allRows) {
                this.handleForeignKeyOnDelete(tableName, row);
                table.rows.delete(id);
                changes++;
            }
        }
        return { rows: [], changes };
    }
    filterRows(rows, where, params) {
        return rows.filter((row) => this.evaluateCondition(row, where, params));
    }
    evaluateCondition(row, condition, params) {
        // Split by AND
        const conditions = condition.split(/\s+AND\s+/i);
        let paramIdx = 0;
        for (const cond of conditions) {
            const match = cond.match(/(\w+)\s*(=|!=|<>|>|<|>=|<=|LIKE|IS)\s*(.+)/i);
            if (!match)
                continue;
            const [, col, op, valExpr] = match;
            const rowVal = row[col];
            let compareVal;
            if (valExpr.trim() === '?') {
                compareVal = params[paramIdx++];
            }
            else if (valExpr.startsWith("'")) {
                compareVal = valExpr.slice(1, -1);
            }
            else if (valExpr.toUpperCase() === 'NULL') {
                compareVal = null;
            }
            else if (!isNaN(Number(valExpr))) {
                compareVal = Number(valExpr);
            }
            else {
                compareVal = valExpr;
            }
            switch (op.toUpperCase()) {
                case '=':
                    if (rowVal !== compareVal)
                        return false;
                    break;
                case '!=':
                case '<>':
                    if (rowVal === compareVal)
                        return false;
                    break;
                case '>':
                    if (!(Number(rowVal) > Number(compareVal)))
                        return false;
                    break;
                case '<':
                    if (!(Number(rowVal) < Number(compareVal)))
                        return false;
                    break;
                case '>=':
                    if (!(Number(rowVal) >= Number(compareVal)))
                        return false;
                    break;
                case '<=':
                    if (!(Number(rowVal) <= Number(compareVal)))
                        return false;
                    break;
                case 'IS':
                    if (compareVal === null && rowVal !== null)
                        return false;
                    break;
                case 'LIKE':
                    if (typeof rowVal === 'string' && typeof compareVal === 'string') {
                        const regex = new RegExp('^' +
                            compareVal.replace(/%/g, '.*').replace(/_/g, '.') +
                            '$', 'i');
                        if (!regex.test(rowVal))
                            return false;
                    }
                    break;
            }
        }
        return true;
    }
}
//# sourceMappingURL=minimal-sql-engine.js.map