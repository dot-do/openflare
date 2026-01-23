/**
 * Minimal In-Memory SQL Engine
 *
 * Provides SQL API compatibility with a lightweight in-memory implementation.
 * Supports CREATE TABLE, INSERT, SELECT, UPDATE, DELETE operations.
 *
 * @module @openflare/do/state/minimal-sql-engine
 */
/** Column definition for a table */
export interface TableColumn {
    name: string;
    type: string;
}
/** Foreign key constraint definition */
export interface ForeignKeyConstraint {
    /** Column(s) in this table that reference foreign table */
    columns: string[];
    /** Referenced table name */
    referencedTable: string;
    /** Referenced column(s) in the foreign table */
    referencedColumns: string[];
    /** ON DELETE behavior: CASCADE, SET NULL, RESTRICT, NO ACTION (default) */
    onDelete: 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';
    /** ON UPDATE behavior: CASCADE, SET NULL, RESTRICT, NO ACTION (default) */
    onUpdate: 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';
}
/** Table structure with columns, rows, and constraints */
export interface Table {
    columns: TableColumn[];
    rows: Map<string, Record<string, unknown>>;
    autoIncrement: number;
    /** Foreign key constraints defined on this table */
    foreignKeys: ForeignKeyConstraint[];
}
/** Result of SQL execution */
export interface SqlExecResult {
    rows: Record<string, unknown>[];
    changes: number;
}
/**
 * Minimal SQL engine for compatibility with sql.exec() API
 */
export declare class MinimalSQLEngine {
    private tables;
    exec(sql: string, params: unknown[]): SqlExecResult;
    private createTable;
    /**
     * Split column definitions handling nested parentheses
     */
    private splitColumnDefs;
    /**
     * Parse ON DELETE or ON UPDATE action from options string
     */
    private parseFKAction;
    /**
     * Validate foreign key constraints for a row being inserted or updated
     * @throws Error if FK constraint is violated
     */
    private validateForeignKeys;
    /**
     * Handle ON DELETE actions for foreign key constraints
     * Called before deleting a row to cascade or restrict based on FK rules
     * @throws Error if deletion is restricted by FK constraint
     */
    private handleForeignKeyOnDelete;
    /**
     * Handle ON UPDATE actions for foreign key constraints
     * Called before updating a row to cascade or restrict based on FK rules
     * @throws Error if update is restricted by FK constraint
     */
    private handleForeignKeyOnUpdate;
    private insert;
    private select;
    private update;
    private delete;
    private filterRows;
    private evaluateCondition;
}
//# sourceMappingURL=minimal-sql-engine.d.ts.map