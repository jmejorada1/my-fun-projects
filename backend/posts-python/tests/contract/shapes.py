import json
import os
from pathlib import Path

from conftest import backend_name

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def shape_of(value):
    """Reduces a JSON value to its keys and types, using an array's first element as its element shape."""
    if isinstance(value, dict):
        return {key: shape_of(item) for key, item in value.items()}
    if isinstance(value, list):
        return [shape_of(value[0])] if value else []
    return json_type(value)


def json_type(value) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    raise TypeError(f"not a JSON value: {value!r}")


def differences(expected, actual, path: str = "$") -> list[str]:
    if isinstance(expected, dict) and isinstance(actual, dict):
        return compare_objects(expected, actual, path)
    if isinstance(expected, list) and isinstance(actual, list):
        return compare_arrays(expected, actual, path)
    if expected == actual:
        return []
    return [f"{path}: expected {describe(expected)}, got {describe(actual)}"]


def compare_objects(expected: dict, actual: dict, path: str) -> list[str]:
    problems = [f"{path}.{key}: missing key" for key in expected.keys() - actual.keys()]
    problems += [f"{path}.{key}: unexpected key" for key in actual.keys() - expected.keys()]
    for key in expected.keys() & actual.keys():
        problems += differences(expected[key], actual[key], f"{path}.{key}")
    return sorted(problems)


def compare_arrays(expected: list, actual: list, path: str) -> list[str]:
    if bool(expected) != bool(actual):
        which = "body" if not actual else "fixture"
        return [f"{path}: array is empty in the {which} only, so element shapes can't be compared"]
    if not expected:
        return []
    return differences(expected[0], actual[0], f"{path}[0]")


def describe(shape) -> str:
    if isinstance(shape, dict):
        return "object"
    if isinstance(shape, list):
        return "array"
    return shape


def assert_shape(name: str, body) -> None:
    path = FIXTURES_DIR / f"{name}.json"
    if os.environ.get("CONTRACT_RECORD") == "1":
        record(path, body)
        return
    assert path.exists(), f"no fixture {path.name}; record it from Java with CONTRACT_RECORD=1"
    problems = differences(json.loads(path.read_text()), shape_of(body))
    assert not problems, f"shape of '{name}' differs from fixture:\n" + "\n".join(problems)


def record(path: Path, body) -> None:
    assert backend_name() == "java", "fixtures are only recorded from the Java backend"
    path.write_text(json.dumps(shape_of(body), indent=2, sort_keys=True) + "\n")
