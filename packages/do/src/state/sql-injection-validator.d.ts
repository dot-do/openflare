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
export declare class SQLInjectionValidator {
    private static readonly TAUTOLOGY_PATTERN;
    private static readonly UNION_PATTERN;
    private static readonly FUNCTION_ABUSE_PATTERN;
    private static readonly SUBQUERY_PATTERN;
    private static readonly STACKED_QUERY_PATTERN;
    private static readonly DESTRUCTIVE_PATTERN;
    private static readonly DELETE_WITHOUT_WHERE_PATTERN;
    private static readonly ORDER_BY_INJECTION_PATTERN;
    private static readonly LIKE_WILDCARD_INJECTION_PATTERN;
    private static readonly PARAM_INJECTION_PATTERN;
    private static readonly PARAM_STACKED_PATTERN;
    private static readonly PARAM_COMMENT_PATTERN;
    private static readonly PARAM_NUMERIC_INJECTION_PATTERN;
    private static readonly INLINE_LITERAL_INJECTION_PATTERN;
    private static readonly INLINE_MULTI_LITERAL_PATTERN;
    /**
     * Validate SQL query for injection patterns.
     * Checks are ordered from cheapest to most expensive for optimal performance.
     *
     * @param sql - The SQL query string to validate
     * @param params - The parameters to be bound to the query
     * @throws Error if an injection pattern is detected
     */
    validateSQL(sql: string, params: unknown[]): void;
    /**
     * Validate parameter count matches placeholder count
     */
    private validateParameterCount;
    /**
     * Validate parameters for suspicious patterns
     */
    private validateParameters;
    /**
     * Check for comment-based injection patterns
     */
    private hasCommentInjection;
    /**
     * Check for escape sequence abuse
     */
    private hasEscapeAbuse;
    /**
     * Check for inline string literals with injection patterns
     */
    private hasInlineLiteralsWithInjection;
    /**
     * Check for unterminated string literals
     */
    private hasUnterminatedString;
}
/** Singleton instance of SQLInjectionValidator */
export declare const sqlInjectionValidator: SQLInjectionValidator;
//# sourceMappingURL=sql-injection-validator.d.ts.map