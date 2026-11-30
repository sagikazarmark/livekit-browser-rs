use super::messaging::BoundedQueue;
use super::*;

/// The largest plain text, in UTF-8 bytes, that [`LocalParticipant::send_text`] sends and a
/// [`PlainTextStream`] accepts.
///
/// LiveKit itself allows far larger text streams. A plain text is read whole before it is
/// delivered, so this bound keeps one sender from making a receiver buffer an unbounded string.
pub const MAX_PLAIN_TEXT_BYTES: usize = 1 << 20;

/// The prefix of the topics this crate uses for its own Data Stream protocol.
///
/// Plain text on these topics is rejected in both directions, so an application cannot collide
/// with the private flow-control streams.
pub const RESERVED_TOPIC_PREFIX: &str = "~livekit-browser/";

pub(super) fn validate_plain_text_topic(operation: &'static str, topic: &str) -> Result<(), Error> {
    if topic.is_empty() {
        return Err(Error::InvalidState {
            operation,
            reason: "plain text topic cannot be empty",
        });
    }
    if topic.starts_with(RESERVED_TOPIC_PREFIX) {
        return Err(Error::InvalidState {
            operation,
            reason: "plain text topic is reserved for this crate's Data Stream protocol",
        });
    }
    Ok(())
}

/// Routing for one plain text sent with [`LocalParticipant::send_text`].
///
/// Plain text is LiveKit's own text stream (`sendText` / `registerTextStreamHandler`) with no
/// wrapper protocol around it, so any LiveKit client reads it: another `livekit-client` page, the
/// official native SDKs, LiveKit Agents, or LiveKit's React chat components on `lk.chat`. It has
/// none of the [Data Stream](TextStreamOptions) backpressure: completion means LiveKit accepted
/// the text for sending, not that anyone read it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PlainTextOptions {
    topic: String,
    attributes: BTreeMap<String, String>,
    destination_identities: Vec<String>,
}

impl PlainTextOptions {
    /// Sends on `topic` to every participant in the room.
    pub fn new(topic: impl Into<String>) -> Self {
        Self {
            topic: topic.into(),
            attributes: BTreeMap::new(),
            destination_identities: Vec::new(),
        }
    }

    /// Attaches string attributes, which receivers get with the text.
    pub fn with_attributes(mut self, attributes: BTreeMap<String, String>) -> Self {
        self.attributes = attributes;
        self
    }

    /// Sends only to these Participant Identities instead of the whole room.
    pub fn with_destination_identities(
        mut self,
        identities: impl IntoIterator<Item = impl Into<String>>,
    ) -> Self {
        self.destination_identities = identities.into_iter().map(Into::into).collect();
        self
    }

    /// Returns the topic that routes the text to receivers' handlers.
    pub fn topic(&self) -> &str {
        &self.topic
    }

    /// Returns the attributes sent with the text.
    pub fn attributes(&self) -> &BTreeMap<String, String> {
        &self.attributes
    }

    /// Returns the destinations; empty means everyone in the room.
    pub fn destination_identities(&self) -> &[String] {
        &self.destination_identities
    }
}

/// What LiveKit reported for one sent plain text.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SentPlainText {
    pub(crate) id: String,
    pub(crate) timestamp: SystemTime,
}

impl SentPlainText {
    /// Returns LiveKit's stream identifier, which receivers see as [`PlainTextMessage::id`].
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Returns the sender's timestamp for the text.
    pub const fn timestamp(&self) -> SystemTime {
        self.timestamp
    }
}

/// One complete plain text received on a registered topic.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PlainTextMessage {
    pub(crate) id: String,
    pub(crate) topic: String,
    pub(crate) sender_identity: Option<String>,
    pub(crate) attributes: BTreeMap<String, String>,
    pub(crate) timestamp: SystemTime,
    pub(crate) text: String,
}

impl PlainTextMessage {
    /// Returns LiveKit's stream identifier, unique per sent text.
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Returns the topic the text arrived on.
    pub fn topic(&self) -> &str {
        &self.topic
    }

    /// Returns the sending Participant Identity when LiveKit supplied one.
    pub fn sender_identity(&self) -> Option<&str> {
        self.sender_identity.as_deref()
    }

    /// Returns the attributes the sender attached.
    pub fn attributes(&self) -> &BTreeMap<String, String> {
        &self.attributes
    }

    /// Returns the sender's timestamp for the text.
    pub const fn timestamp(&self) -> SystemTime {
        self.timestamp
    }

    /// Returns the whole text.
    pub fn text(&self) -> &str {
        &self.text
    }
}

/// Why an incoming plain text was not delivered.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[non_exhaustive]
pub enum PlainTextFailureReason {
    /// The text is longer than [`MAX_PLAIN_TEXT_BYTES`]; reading stopped at the limit.
    TooLarge,
    /// The stream ended before its end, typically because the sender left.
    AbnormalEnd,
    /// LiveKit could not read the stream for another reason.
    ReadFailed,
}

/// An incoming plain text that started but could not be delivered.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PlainTextFailure {
    pub(crate) id: String,
    pub(crate) topic: String,
    pub(crate) sender_identity: Option<String>,
    pub(crate) reason: PlainTextFailureReason,
}

impl PlainTextFailure {
    /// Returns LiveKit's stream identifier.
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Returns the topic the text arrived on.
    pub fn topic(&self) -> &str {
        &self.topic
    }

    /// Returns the sending Participant Identity when LiveKit supplied one.
    pub fn sender_identity(&self) -> Option<&str> {
        self.sender_identity.as_deref()
    }

    /// Returns why the text was not delivered.
    pub const fn reason(&self) -> PlainTextFailureReason {
        self.reason
    }
}

/// One observation from a [`PlainTextStream`].
#[derive(Clone, Debug, Eq, PartialEq)]
#[non_exhaustive]
pub enum PlainTextStreamItem {
    /// A complete text from a Remote Participant.
    Message(PlainTextMessage),
    /// A text that started arriving but could not be read whole.
    Failed(PlainTextFailure),
    /// This subscriber fell behind and the oldest buffered items were dropped.
    Lagged {
        /// The exact number of items dropped since the previous stream item.
        dropped: usize,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[cfg_attr(not(any(target_arch = "wasm32", test)), allow(dead_code))]
pub(super) enum PlainTextDelivery {
    Message(PlainTextMessage),
    Failed(PlainTextFailure),
}

pub(super) type PlainTextQueue = BoundedQueue<PlainTextDelivery>;

pub(super) struct PlainTextSubscription {
    #[cfg(all(test, not(target_arch = "wasm32")))]
    pub(super) topic: String,
    pub(super) queue: Weak<RefCell<PlainTextQueue>>,
}

pub(super) struct PlainTextRegistrationInner {
    pub(super) active: Rc<Cell<bool>>,
    pub(super) session: Weak<SessionInner>,
    #[cfg(target_arch = "wasm32")]
    pub(super) registration_id: u32,
    #[cfg(target_arch = "wasm32")]
    pub(super) _callback: wasm_bindgen::closure::Closure<dyn FnMut(wasm_bindgen::JsValue)>,
}

impl PlainTextRegistrationInner {
    fn is_active(&self) -> bool {
        self.active.get()
            && self
                .session
                .upgrade()
                .is_some_and(|session| session.lifecycle.get() == SessionLifecycle::Active)
    }

    fn unregister(&self) {
        if self.active.replace(false) {
            #[cfg(target_arch = "wasm32")]
            adapter::drop_plain_text_handler(self.registration_id);
        }
    }
}

impl Drop for PlainTextRegistrationInner {
    fn drop(&mut self) {
        self.unregister();
    }
}

/// The handler for one plain text topic, as a browser-thread-local bounded stream.
///
/// Created by [`RoomSession::register_plain_text_handler`]. Each text is read whole before it
/// is delivered, and texts are delivered in the order they finish arriving. When a consumer
/// falls behind, the oldest buffered item is dropped and the stream reports the exact count
/// through [`PlainTextStreamItem::Lagged`]. The stream ends after [`unregister`], and when the
/// Room Session begins leaving. Dropping it unregisters the topic.
///
/// The Local Participant's own sent texts are not delivered here: LiveKit does not echo a text
/// stream back to its sender.
///
/// [`unregister`]: Self::unregister
pub struct PlainTextStream {
    pub(super) topic: String,
    pub(super) queue: Rc<RefCell<PlainTextQueue>>,
    pub(super) registration: Rc<PlainTextRegistrationInner>,
}

impl PlainTextStream {
    /// Returns the registered topic.
    pub fn topic(&self) -> &str {
        &self.topic
    }

    /// Whether the topic still accepts incoming texts.
    ///
    /// Returns `false` after [`unregister`](Self::unregister) and once the Room Session begins
    /// leaving.
    pub fn is_active(&self) -> bool {
        self.registration.is_active()
    }

    /// Stops accepting texts on this topic and ends the stream after what is buffered.
    ///
    /// Calling this twice is harmless. The topic can then be registered again.
    pub fn unregister(&self) {
        self.registration.unregister();
        self.queue.borrow_mut().close();
    }
}

impl Stream for PlainTextStream {
    type Item = PlainTextStreamItem;

    fn poll_next(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        self.queue.borrow_mut().poll_next_mapped(
            context,
            |delivery| match delivery {
                PlainTextDelivery::Message(message) => PlainTextStreamItem::Message(message),
                PlainTextDelivery::Failed(failure) => PlainTextStreamItem::Failed(failure),
            },
            |dropped| PlainTextStreamItem::Lagged { dropped },
        )
    }
}

/// What the adapter reports after `sendText` resolves.
#[cfg(any(target_arch = "wasm32", test))]
#[derive(Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, allow(dead_code))]
pub(crate) struct AdapterSentPlainText {
    id: String,
    #[cfg_attr(test, ts(type = "number"))]
    timestamp_millis: u64,
}

#[cfg(any(target_arch = "wasm32", test))]
impl AdapterSentPlainText {
    #[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
    pub(crate) fn into_sent(self) -> SentPlainText {
        SentPlainText {
            id: self.id,
            timestamp: std::time::UNIX_EPOCH + Duration::from_millis(self.timestamp_millis),
        }
    }
}

/// One incoming plain text, or the failure to read it, as the adapter reports it.
///
/// `failure` names a [`PlainTextFailureReason`]; when it is absent, `text` is the whole text.
#[cfg(any(target_arch = "wasm32", test))]
#[derive(Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, allow(dead_code))]
pub(crate) struct AdapterPlainText {
    id: String,
    topic: String,
    sender_identity: Option<String>,
    attributes: BTreeMap<String, String>,
    #[cfg_attr(test, ts(type = "number"))]
    timestamp_millis: u64,
    text: Option<String>,
    failure: Option<String>,
}

#[cfg(any(target_arch = "wasm32", test))]
impl AdapterPlainText {
    #[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
    pub(super) fn into_delivery(self) -> PlainTextDelivery {
        let reason = match self.failure.as_deref() {
            None => None,
            Some("TooLarge") => Some(PlainTextFailureReason::TooLarge),
            Some("AbnormalEnd") => Some(PlainTextFailureReason::AbnormalEnd),
            Some(_) => Some(PlainTextFailureReason::ReadFailed),
        };
        match (reason, self.text) {
            (None, Some(text)) => PlainTextDelivery::Message(PlainTextMessage {
                id: self.id,
                topic: self.topic,
                sender_identity: self.sender_identity,
                attributes: self.attributes,
                timestamp: std::time::UNIX_EPOCH + Duration::from_millis(self.timestamp_millis),
                text,
            }),
            (reason, _) => PlainTextDelivery::Failed(PlainTextFailure {
                id: self.id,
                topic: self.topic,
                sender_identity: self.sender_identity,
                reason: reason.unwrap_or(PlainTextFailureReason::ReadFailed),
            }),
        }
    }
}
