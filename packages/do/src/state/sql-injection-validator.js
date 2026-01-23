/**
 * SQL Injection Validator
 *
 * Provides active protection against SQL injection attacks by detecting
 * suspicious patterns in SQL queries and parameters.
 *
 * Performance optimizations:
 * - Combined regex patterns to reduce iteration
 * - Simple string checks before expensive regex operations
 * - Early returns to skip unnecessary checks
 * - Precompiled patterns with static readonly
 *
 * @module @openflare/do/state/sql-injection-validator
 */
/**
 * SQL Injection Validator
 *
 * Detects and blocks common SQL injection attack patterns including:
 * - Tautologies (OR 1=1)
 * - UNION injection
 * - Comment-based attacks
 * - Stacked queries
 * - Destructive operations
 * - Function abuse (CHAR, SLEEP, etc.)
 */
export class SQLInjectionValidator {
    // Combined tautology pattern - more performant than testing multiple patterns
    // Note: Trailing \b removed because quoted patterns like '1'='1' don't end on word boundary
    static TAUTOLOGY_PATTERN = /\b(?:OR|AND)\s+(?:1\s*=\s*1\b|'1'\s*=\s*'1'|1\s*=\s*'1'|'1'\s*=\s*1\b|''?\s*=\s*''?)/i;
    // Combined UNION pattern
    static UNION_PATTERN = /\bUNION\b\s*(?:\bALL\b\s*)?\bSELECT\b/i;
    // Combined function abuse pattern
    static FUNCTION_ABUSE_PATTERN = /(?:\bCHAR\s*\([^)]+\)\s*(?:OR|AND)|0x[0-9a-fA-F]+\s*(?:OR|AND)|\bSLEEP\s*\(|\bBENCHMARK\s*\(|\bWAITFOR\b|\bPG_SLEEP\s*\()/i;
    // Subquery injection pattern
    static SUBQUERY_PATTERN = /=\s*\(\s*SELECT\b/i;
    // Stacked query pattern - multiple statements separated by semicolon
    static STACKED_QUERY_PATTERN = /;\s*(?:SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE|EXEC|EXECUTE)\b/i;
    // Combined destructive operations pattern
    static DESTRUCTIVE_PATTERN = /\b(?:DROP\s+(?:TABLE|DATABASE)|TRUNCATE\s+TABLE|ALTER\s+TABLE\b.*\bDROP)\b/i;
    // DELETE without WHERE pattern
    static DELETE_WITHOUT_WHERE_PATTERN = /^\s*DELETE\s+FROM\s+\S+\s*$/i;
    // ORDER BY injection pattern (enumeration attack)
    static ORDER_BY_INJECTION_PATTERN = /\bORDER\s+BY\s+\d+\s*,\s*\d+\s*,\s*\d+/i;
    // LIKE wildcard injection pattern
    static LIKE_WILDCARD_INJECTION_PATTERN = /\bLIKE\s+'[^']*%[^']*'\s*(?:OR|AND)\s+\d+\s*=\s*\d+/i;
    // Parameter validation patterns
    static PARAM_INJECTION_PATTERN = /'\s*(?:OR|AND)\s*'?\d*'?\s*=\s*'?\d*'?/i;
    static PARAM_STACKED_PATTERN = /;\s*(?:DROP|SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|TRUNCATE)/i;
    static PARAM_COMMENT_PATTERN = /--(?:\s*$|\s*\w)/;
    static PARAM_NUMERIC_INJECTION_PATTERN = /^\d+\s+(?:OR|AND)\s+\d+\s*=\s*\d+/i;
    // Inline literals with injection pattern
    static INLINE_LITERAL_INJECTION_PATTERN = /WHERE\s+\w+\s*=\s*'([^']*(?:''[^']*)*)'/i;
    static INLINE_MULTI_LITERAL_PATTERN = /WHERE\s+\w+\s*=\s*'[^']+'\s+AND\s+\w+\s*=\s*'[^']+'/i;
    /**
     * Validate SQL query for injection patterns.
     * Checks are ordered from cheapest to most expensive for optimal performance.
     *
     * @param sql - The SQL query string to validate
     * @param params - The parameters to be bound to the query
     * @throws Error if an injection pattern is detected
     */
    validateSQL(sql, params) {
        const normalizedSql = sql.trim();
        const sqlLength = normalizedSql.length;
        // Fast path: very short queries are unlikely to be attacks
        // Skip detailed checks for trivial queries
        if (sqlLength < 10) {
            // Still validate parameter count for short queries
            this.validateParameterCount(normalizedSql, params);
            return;
        }
        // 1. Check for unterminated strings (cheapest check - simple counting)
        if (this.hasUnterminatedString(normalizedSql)) {
            throw new Error('SQL syntax error: unterminated string literal');
        }
        // 2. Validate parameter count matches placeholder count (cheap check)
        this.validateParameterCount(normalizedSql, params);
        // 3. Check for semicolons first (cheap string check before regex)
        if (normalizedSql.includes(';')) {
            if (SQLInjectionValidator.STACKED_QUERY_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: multiple statements not allowed');
            }
        }
        // 4. Check for destructive operations (only if keywords present)
        const upperSql = normalizedSql.toUpperCase();
        if (upperSql.includes('DROP') ||
            upperSql.includes('TRUNCATE') ||
            upperSql.includes('ALTER')) {
            if (SQLInjectionValidator.DESTRUCTIVE_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: DROP/TRUNCATE not allowed');
            }
        }
        // 5. Check for DELETE without WHERE clause
        if (upperSql.startsWith('DELETE')) {
            if (SQLInjectionValidator.DELETE_WITHOUT_WHERE_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: DELETE without WHERE requires confirmation');
            }
        }
        // 6. Check for UNION injection (only if UNION present)
        if (upperSql.includes('UNION')) {
            if (SQLInjectionValidator.UNION_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: UNION attack pattern');
            }
        }
        // 7. Check for comment-based injection (only if comment chars present)
        if (normalizedSql.includes('--') ||
            normalizedSql.includes('/*') ||
            normalizedSql.includes('#')) {
            if (this.hasCommentInjection(normalizedSql)) {
                throw new Error('SQL injection detected: comment-based attack pattern');
            }
        }
        // 8. Check for tautology (only if OR/AND present)
        if (upperSql.includes(' OR ') || upperSql.includes(' AND ')) {
            if (SQLInjectionValidator.TAUTOLOGY_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: tautology/always-true condition');
            }
        }
        // 9. Check for escape sequence abuse (only if escapes present)
        if (normalizedSql.includes("\\'") || normalizedSql.includes("''")) {
            if (this.hasEscapeAbuse(normalizedSql)) {
                throw new Error('SQL injection detected: escape sequence abuse');
            }
        }
        // 10. Check for function abuse (only if function-like syntax present)
        if (normalizedSql.includes('(') &&
            (upperSql.includes('CHAR') ||
                upperSql.includes('SLEEP') ||
                upperSql.includes('BENCHMARK') ||
                upperSql.includes('WAITFOR') ||
                upperSql.includes('PG_SLEEP') ||
                normalizedSql.includes('0x'))) {
            if (SQLInjectionValidator.FUNCTION_ABUSE_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: function/encoding abuse');
            }
        }
        // 11. Check for subquery injection (only for SELECT/UPDATE/DELETE)
        if (upperSql.includes('SELECT') &&
            !upperSql.startsWith('CREATE') &&
            !upperSql.startsWith('INSERT')) {
            if (SQLInjectionValidator.SUBQUERY_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: subquery attack pattern');
            }
        }
        // 12. Check for ORDER BY injection (only if ORDER BY present)
        if (upperSql.includes('ORDER BY')) {
            if (SQLInjectionValidator.ORDER_BY_INJECTION_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: ORDER BY column enumeration');
            }
        }
        // 13. Check for LIKE wildcard abuse (only if LIKE present)
        if (upperSql.includes('LIKE')) {
            if (SQLInjectionValidator.LIKE_WILDCARD_INJECTION_PATTERN.test(normalizedSql)) {
                throw new Error('SQL injection detected: LIKE wildcard abuse');
            }
        }
        // 14. Check for inline string literals with injection patterns (only if WHERE present)
        if (upperSql.includes('WHERE') && normalizedSql.includes("'")) {
            if (this.hasInlineLiteralsWithInjection(normalizedSql)) {
                throw new Error('SQL injection detected: use parameterized queries instead of inline literals');
            }
        }
        // 15. Validate parameters for suspicious content
        this.validateParameters(params);
    }
    /**
     * Validate parameter count matches placeholder count
     */
    validateParameterCount(sql, params) {
        // Count ? placeholders - simple iteration is faster than regex for small strings
        let placeholderCount = 0;
        for (let i = 0; i < sql.length; i++) {
            if (sql.charCodeAt(i) === 63) {
                // '?' char code
                placeholderCount++;
            }
        }
        if (placeholderCount !== params.length) {
            throw new Error(`SQL parameter mismatch: expected ${placeholderCount} parameters but got ${params.length}`);
        }
    }
    /**
     * Validate parameters for suspicious patterns
     */
    validateParameters(params) {
        for (let i = 0; i < params.length; i++) {
            const param = params[i];
            if (typeof param === 'string') {
                // Check for SQL injection patterns in string parameters
                if (SQLInjectionValidator.PARAM_INJECTION_PATTERN.test(param)) {
                    throw new Error('SQL injection detected: suspicious parameter value');
                }
                // Check for semicolon with SQL keywords (statement separator)
                if (param.includes(';') &&
                    SQLInjectionValidator.PARAM_STACKED_PATTERN.test(param)) {
                    throw new Error('SQL injection detected: semicolon/statement in parameter');
                }
                // Check for comment sequences in parameters
                if (param.includes('--') &&
                    SQLInjectionValidator.PARAM_COMMENT_PATTERN.test(param)) {
                    throw new Error('SQL injection detected: comment sequence in parameter');
                }
                // Check for numeric injection patterns
                if (SQLInjectionValidator.PARAM_NUMERIC_INJECTION_PATTERN.test(param)) {
                    throw new Error('SQL injection detected: numeric parameter contains injection');
                }
            }
        }
    }
    /**
     * Check for comment-based injection patterns
     */
    hasCommentInjection(sql) {
        // Check for double-dash comments that aren't at the end
        if (sql.includes('--')) {
            const dashIndex = sql.indexOf('--');
            // Allow comments only if they're at the very end (with optional whitespace)
            const afterDash = sql.slice(dashIndex + 2);
            if (!/^\s*$/.test(afterDash) && dashIndex !== 0) {
                return true;
            }
        }
        // Check for C-style comments
        if (sql.includes('/*')) {
            return true;
        }
        // Check for hash comments (MySQL style) that aren't at the end
        if (sql.includes('#')) {
            const hashIndex = sql.indexOf('#');
            const afterHash = sql.slice(hashIndex + 1);
            if (!/^\s*$/.test(afterHash) && hashIndex !== 0) {
                return true;
            }
        }
        return false;
    }
    /**
     * Check for escape sequence abuse
     */
    hasEscapeAbuse(sql) {
        // Check for backslash escaped quote followed by OR/AND
        const backslashIdx = sql.indexOf("\\'");
        if (backslashIdx !== -1) {
            const afterMatch = sql.slice(backslashIdx + 2);
            if (/^\s*(?:OR|AND)/i.test(afterMatch)) {
                return true;
            }
        }
        // Check for double single quote followed by OR/AND
        const doubleQuoteIdx = sql.indexOf("''");
        if (doubleQuoteIdx !== -1) {
            const afterMatch = sql.slice(doubleQuoteIdx + 2);
            if (/^\s*(?:OR|AND)/i.test(afterMatch)) {
                return true;
            }
        }
        return false;
    }
    /**
     * Check for inline string literals with injection patterns
     */
    hasInlineLiteralsWithInjection(sql) {
        // Check for WHERE clause with inline string literals that contain injection patterns
        const whereMatch = sql.match(SQLInjectionValidator.INLINE_LITERAL_INJECTION_PATTERN);
        if (whereMatch) {
            const literalContent = whereMatch[1];
            // Check if the literal contains SQL keywords suggesting injection
            if (/'?\s*(?:OR|AND)\s+'?\d*'?\s*=\s*'?\d*'?/i.test(literalContent)) {
                return true;
            }
        }
        // Check for multiple inline literals in WHERE clause
        if (!sql.toUpperCase().startsWith('CREATE')) {
            if (SQLInjectionValidator.INLINE_MULTI_LITERAL_PATTERN.test(sql)) {
                return true;
            }
        }
        return false;
    }
    /**
     * Check for unterminated string literals
     */
    hasUnterminatedString(sql) {
        // Count single quotes, accounting for escaped quotes
        // Use simple iteration for performance
        let quoteCount = 0;
        let i = 0;
        while (i < sql.length) {
            if (sql.charCodeAt(i) === 39) {
                // Single quote char code
                // Check for doubled quote (escape)
                if (i + 1 < sql.length && sql.charCodeAt(i + 1) === 39) {
                    i += 2; // Skip both quotes
                    continue;
                }
                quoteCount++;
            }
            i++;
        }
        return quoteCount % 2 !== 0;
    }
}
/** Singleton instance of SQLInjectionValidator */
export const sqlInjectionValidator = new SQLInjectionValidator();
//# sourceMappingURL=sql-injection-validator.js.map