import io
import json
import os
from email.message import Message
import unittest
from urllib.error import HTTPError
from urllib.request import HTTPHandler, HTTPSHandler
from urllib.response import addinfourl
from unittest.mock import patch

import deploy
import shard
import service_requests
from service_requests import service_json
from test_shard import configuration


class ServiceTransportTest(unittest.TestCase):
    def test_a_read_carries_the_service_user_agent_and_no_credential(self):
        response = io.BytesIO(b'{"ok": true}')
        with patch.dict(os.environ, {"OPERATOR_TOKEN": "test-token"}), \
                patch("service_requests.build_opener") as opener:
            opener.return_value.open.return_value.__enter__.return_value = response
            self.assertEqual(service_json("https://identity.test/api/guardian"), {"ok": True})
            request = opener.return_value.open.call_args.args[0]
            self.assertEqual(request.get_method(), "GET")
            self.assertEqual(request.get_header("User-agent"), "realms-shard-init")
            self.assertEqual(request.get_header("Authorization"), None)

    def test_config_refuses_http_guardian_before_any_request(self):
        config = {**configuration(), "guardian_url": "http://identity.test/api/guardian"}
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            shard.validate_shard_identity(config)

    def test_reads_never_follow_even_same_origin_redirects(self):
        route = "https://identity.test/api/guardian"
        for target in ("https://identity.test/elsewhere", "https://other.test/steal", "http://other.test/steal"):
            with self.subTest(target=target):
                requests = []

                def transport(request):
                    requests.append(request.full_url)
                    headers = Message()
                    if len(requests) == 1:
                        headers["Location"] = target
                        status = 302
                    else:
                        status = 200
                    response = addinfourl(io.BytesIO(json.dumps({"shard": None}).encode()), headers, request.full_url, status)
                    response.msg = "Fixture response"
                    return response

                with patch.object(HTTPSHandler, "https_open", side_effect=transport), \
                        patch.object(HTTPHandler, "http_open", side_effect=transport):
                    with self.assertRaises((HTTPError, RuntimeError)):
                        service_json(route)
                self.assertEqual(len(requests), 1)


class ServiceFailureTest(unittest.TestCase):
    def test_status_and_fixed_code_survive_without_printing_the_body(self):
        failure = HTTPError("https://identity.test/api/guardian", 409, "Conflict", {}, io.BytesIO(b'{"error":"relay_target_differs","detail":"private"}'))
        with patch.object(service_requests, "build_opener") as transport:
            transport.return_value.open.side_effect = failure
            with self.assertRaises(HTTPError) as raised:
                service_json("https://identity.test/api/guardian")
        self.assertEqual(raised.exception.code, 409)
        self.assertEqual(raised.exception.service_code, "relay_target_differs")
        self.assertNotIn("private", str(raised.exception))
