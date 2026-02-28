let accessToken = '';

// Parse URL parameters
const params = new URLSearchParams(window.location.search);
accessToken = params.get('token') || '';
const userId = params.get('userId') || '-';
const email = params.get('email') || '-';
const name = params.get('name') || '-';

// Display user info
document.getElementById('userId').textContent = userId;
document.getElementById('userEmail').textContent = email;
document.getElementById('userName').textContent = name;
document.getElementById('tokenText').textContent = accessToken || 'No token provided';

// Wire up buttons
document.getElementById('copyBtn').addEventListener('click', copyToken);
document.getElementById('testBtn').addEventListener('click', testToken);

// Store in localStorage for convenience
if (accessToken) {
    localStorage.setItem('wellvantage_token', accessToken);
    localStorage.setItem('wellvantage_user', JSON.stringify({ userId, email, name }));
}

function copyToken() {
    if (!accessToken) {
        alert('No token to copy!');
        return;
    }

    navigator.clipboard.writeText(accessToken).then(() => {
        const btn = document.querySelector('.copy-btn');
        const originalText = btn.textContent;
        btn.textContent = '✅ Copied!';
        btn.classList.add('copied');

        setTimeout(() => {
            btn.textContent = originalText;
            btn.classList.remove('copied');
        }, 2000);
    }).catch(err => {
        alert('Failed to copy: ' + err.message);
    });
}

async function testToken() {
    if (!accessToken) {
        alert('No token available to test!');
        return;
    }

    try {
        const response = await fetch('http://localhost:8000/graphql', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify({
                query: '{ me { id email name role } }'
            })
        });

        const payload = await response.json();

        if (response.ok && payload?.data?.me) {
            alert('✅ Token is valid!\n\n' + JSON.stringify(payload.data.me, null, 2));
        } else {
            const message = payload?.errors?.[0]?.message || response.statusText;
            alert('❌ Token validation failed: ' + message);
        }
    } catch (error) {
        alert('❌ Error testing token: ' + error.message);
    }
}
