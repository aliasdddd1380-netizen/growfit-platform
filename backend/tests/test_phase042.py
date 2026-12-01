from datetime import date, timedelta
from test_integration import client, account, ORIGIN, PASS
from test_athletes import login


def test_extended_profile_defaults_and_revision(client):
    sid = account(client, 'student', 'profile@example.com').json()['id']
    path = '/api/v1/athletes/'
    old = {'revision': 0, 'name': 'Runner', 'sport': 'Running', 'goal': 'Endurance'}
    r = client.put(path + 'me/profile', headers=ORIGIN, json=old)
    assert r.status_code == 200
    assert r.json()['data']['training_level'] == 'beginner'
    assert r.json()['data']['training_days_per_week'] is None
    saved = {**old, 'revision': 1, 'training_level': 'advanced', 'training_days_per_week': 5,
             'session_minutes': 75, 'equipment_access': 'Track, dumbbells'}
    r = client.put(path + 'me/profile', headers=ORIGIN, json=saved)
    assert r.status_code == 200 and r.json()['revision'] == 2
    assert client.get(path + sid + '/profile').json()['data']['training_level'] == 'advanced'
    assert client.put(path + 'me/profile', headers=ORIGIN, json={**saved, 'revision': 2, 'training_days_per_week': 9}).status_code == 422


def test_structured_assessment_bmi_summary_and_pagination(client):
    sid = account(client, 'student', 'metrics@example.com').json()['id']
    path = '/api/v1/athletes/'
    one = {'date': (date.today() - timedelta(days=7)).isoformat(), 'weight_kg': 80, 'height_cm': 180,
           'waist_cm': 90, 'chest_cm': 100, 'pushups_reps': 20, 'plank_seconds': 60}
    two = {'date': date.today().isoformat(), 'weight_kg': 78, 'height_cm': 180,
           'waist_cm': 88, 'run_1km_seconds': 300, 'body_fat_percent': 18.5}
    r1 = client.post(path + 'me/assessments', headers=ORIGIN, json=one)
    r2 = client.post(path + 'me/assessments', headers=ORIGIN, json=two)
    assert r1.status_code == 201 and r1.json()['bmi'] == 24.7
    assert r2.status_code == 201 and r2.json()['bmi'] == 24.1
    summary = client.get(path + sid + '/summary').json()
    assert summary['total_assessments'] == 2
    assert summary['latest']['run_1km_seconds'] == 300
    assert summary['weight_change_kg'] == -2
    assert len(client.get(path + sid + '/assessments?limit=1&offset=0').json()) == 1
    assert len(client.get(path + sid + '/assessments?limit=1&offset=1').json()) == 1
    assert client.get(path + sid + '/assessments?limit=201').status_code == 422
    assert client.post(path + 'me/assessments', headers=ORIGIN, json={**two, 'body_fat_percent': 99}).status_code == 422
    assert client.post(path + 'me/assessments', headers=ORIGIN, json={**two, 'pushups_reps': -1}).status_code == 422


def test_summary_requires_assessment_grant(client):
    path = '/api/v1/athletes/'
    coach = account(client, 'coach', 'coach42@example.com').json()['id']
    sid = account(client, 'student', 'student42@example.com').json()['id']
    client.post(path + 'me/assessments', headers=ORIGIN, json={'date': date.today().isoformat(), 'weight_kg': 70, 'height_cm': 175})
    login(client, 'coach42@example.com')
    assert client.get(path + sid + '/summary').status_code == 404
    assert client.post('/api/v1/links/invite', headers=ORIGIN, json={'email': 'student42@example.com'}).status_code == 202
    login(client, 'student42@example.com')
    link = f'/api/v1/links/{coach}/{sid}'
    assert client.post(link + '/decision', headers=ORIGIN, json={'accept': True}).status_code == 200
    assert client.put(path + 'me/grants/' + coach, headers=ORIGIN, json={'scopes': ['assessments']}).status_code == 200
    login(client, 'coach42@example.com')
    assert client.get(path + sid + '/summary').status_code == 200
    assert client.get(path + sid + '/summary').json()['latest']['bmi'] == 22.9

