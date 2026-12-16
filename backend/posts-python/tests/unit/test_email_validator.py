import pytest
from pydantic import ValidationError

from app.schemas.common import ApiModel, Email


class Holder(ApiModel):
    email: Email


@pytest.mark.parametrize("value", ["a@b", "user@example.com", "a.b+c@d.e.f"])
def test_well_formed_emails_are_valid(value):
    assert Holder(email=value).email == value


@pytest.mark.parametrize("value", ["not-an-email", "@b", "a@", "a@@b", "a b@c", "a@b c", "a@b\n", "a@b\r\n", "\na@b"])
def test_malformed_emails_report_the_email_error(value):
    with pytest.raises(ValidationError) as caught:
        Holder(email=value)

    assert caught.value.errors()[0]["type"] == "email"


@pytest.mark.parametrize("value", ["", "   ", None])
def test_blank_emails_report_only_not_blank(value):
    with pytest.raises(ValidationError) as caught:
        Holder(email=value)

    assert [e["type"] for e in caught.value.errors()] == ["not_blank"]


def test_missing_email_reports_not_blank():
    with pytest.raises(ValidationError) as caught:
        Holder()

    assert [e["type"] for e in caught.value.errors()] == ["not_blank"]
