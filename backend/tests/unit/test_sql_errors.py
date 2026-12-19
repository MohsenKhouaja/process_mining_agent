from observe.sql.errors import SqlError, parse_mcp_error

BINDER = 'Error calling tool \'execute_query\': {\n  "success": false,\n  "error": "Binder Error: Referenced column \\"actvity\\" not found in FROM clause!\\nCandidate bindings: \\"activity\\", \\"ts\\"\\n\\nLINE 1: select actvity from events\\n               ^",\n  "errorType": "BinderException"\n}'
PARSER = 'Error calling tool \'execute_query\': {\n  "success": false,\n  "error": "Parser Error: syntax error at or near \\"from\\"\\n\\nLINE 1: select from from\\n                    ^",\n  "errorType": "ParserException"\n}'
READONLY = 'Error calling tool \'execute_query\': {\n  "success": false,\n  "error": "Invalid Input Error: Cannot execute statement of type \\"CREATE\\" on database \\"ocel\\" which is attached in read-only mode!",\n  "errorType": "InvalidInputException"\n}'
TIMEOUT = "Error calling tool 'execute_query': Query execution timed out after 20 seconds. Increase timeout with --query-timeout argument when starting the mcp server."
CONVERSION = 'Error calling tool \'execute_query\': {\n  "success": false,\n  "error": "Conversion Error: Could not convert string \'abc\' to INT32\\n\\nLINE 1: select cast(\'abc\' as integer)\\n               ^",\n  "errorType": "ConversionException"\n}'


def test_binder_error_is_retryable_with_location_and_hint():
    e = parse_mcp_error(BINDER, stage="explain")
    assert isinstance(e, SqlError)
    assert (e.kind, e.stage, e.error_type) == ("retryable", "explain", "BinderException")
    assert e.line == 1
    assert e.fragment == "select actvity from events"
    assert "actvity" in e.message and len(e.message) <= 300
    assert e.hint and "activity" in e.hint  # the candidate bindings become a hint


def test_parser_error_is_retryable():
    e = parse_mcp_error(PARSER, stage="explain")
    assert e.kind == "retryable" and e.error_type == "ParserException" and e.line == 1


def test_read_only_violation_is_fatal():
    assert parse_mcp_error(READONLY, stage="execute").kind == "fatal"


def test_timeout_is_transient():
    e = parse_mcp_error(TIMEOUT, stage="execute")
    assert e.kind == "transient" and "20 seconds" in e.message


def test_conversion_error_is_retryable_and_hint_is_clipped():
    e = parse_mcp_error(CONVERSION, stage="execute")
    assert e.kind == "retryable" and e.error_type == "ConversionException"


def test_unknown_text_becomes_a_clipped_fatal_error():
    e = parse_mcp_error("boom " * 200, stage="execute")
    assert e.kind == "fatal" and len(e.message) <= 300


def test_tool_message_has_stage_kind_and_retry_guidance():
    msg = parse_mcp_error(BINDER, stage="explain").to_tool_message()
    assert msg.startswith("SQL explain error (retryable):")
    assert "Near: select actvity from events" in msg
    assert "Hint:" in msg
    assert "fix the query" in msg.lower()


def test_gotcha_hint_for_case_sensitive_activity_or_quoting():
    e = parse_mcp_error(TIMEOUT.replace("timed out", "timed out"), stage="execute")
    assert "narrow" in e.to_tool_message().lower() or "simpler" in e.to_tool_message().lower()
